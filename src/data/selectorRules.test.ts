import { describe, expect, it } from 'vitest';
import { evaluateSelector, ipRequirement, materialRecommendation } from './selectorRules';
import type { Environment, Measurement } from '../types';

const BASE: Environment = {
  location: 'indoor',
  tempMin: 15,
  tempMax: 35,
  humidity: 60,
  dust: 'low',
  water: 'none',
  corrosive: false,
  vibration: false,
  explosionRisk: false,
};

const MEASUREMENTS: Measurement[] = [
  'level',
  'temperature',
  'pressure',
  'presence',
  'gas',
];

describe('Tab 1 – cấp bảo vệ IP', () => {
  it('trong nhà, bụi thấp, không nước → IP54', () => {
    expect(ipRequirement(BASE).code).toBe('IP54');
  });

  it('bụi cao và xịt nước → IP65', () => {
    expect(
      ipRequirement({ ...BASE, dust: 'high', water: 'spray' }).code,
    ).toBe('IP65');
  });

  it('ngâm nước → ít nhất IP67 và nêu giới hạn chưa xác định độ sâu', () => {
    const result = ipRequirement({ ...BASE, dust: 'high', water: 'submersion' });
    expect(result.code).toBe('IP67');
    expect(result.reasons.join(' ')).toContain('IP68');
  });

  it('ngoài trời nâng tối thiểu lên IP65', () => {
    expect(
      ipRequirement({ ...BASE, location: 'outdoor', dust: 'low', water: 'none' })
        .code,
    ).toBe('IP65');
  });
});

describe('Tab 1 – vật liệu vỏ', () => {
  it('có hóa chất ăn mòn thì không khuyên vỏ nhựa thông thường', () => {
    const result = materialRecommendation({ ...BASE, corrosive: true });
    expect(result.label).toContain('316L');
    expect(result.reasons.join(' ')).toContain('không chọn');
  });

  it('ngoài trời cần chống UV', () => {
    const result = materialRecommendation({ ...BASE, location: 'outdoor' });
    expect(result.reasons.join(' ')).toContain('UV');
  });
});

describe('Tab 1 – chọn cảm biến', () => {
  it.each(MEASUREMENTS)('đại lượng %s trả về 2–3 phương án kèm lý do', (measurement) => {
    const result = evaluateSelector(BASE, measurement);
    expect(result.blocked).toBe(false);
    expect(result.selected.length).toBeGreaterThanOrEqual(2);
    expect(result.selected.length).toBeLessThanOrEqual(3);
    for (const item of result.selected) {
      expect(item.option.strengths.length).toBeGreaterThan(0);
      expect(item.option.cautions.length).toBeGreaterThan(0);
    }
  });

  it('phương án bị loại có lý do rõ ràng', () => {
    const result = evaluateSelector(BASE, 'level');
    expect(result.rejected.length).toBeGreaterThan(0);
    for (const item of result.rejected) {
      expect(item.reason.trim().length).toBeGreaterThan(0);
    }
  });

  it('nguy cơ cháy nổ chặn mọi đề xuất thiết bị', () => {
    const result = evaluateSelector({ ...BASE, explosionRisk: true }, 'gas');
    expect(result.blocked).toBe(true);
    expect(result.selected).toEqual([]);
    expect(result.rejected).toEqual([]);
    expect(result.warning).toContain('KHÔNG đề xuất');
  });

  it('mọi nguồn đều được đánh dấu chưa kiểm chứng, không bịa nguồn đã xác thực', () => {
    for (const measurement of MEASUREMENTS) {
      const result = evaluateSelector(BASE, measurement);
      for (const source of result.sources) {
        expect(source.verified).toBe(false);
        expect(source.note).toContain('Chưa kiểm chứng');
      }
    }
  });

  it('không chứa giá hoặc mã sản phẩm cụ thể', () => {
    const result = evaluateSelector(BASE, 'temperature');
    const text = JSON.stringify(result.selected);
    expect(text).not.toMatch(/\b\d+\s?(USD|VND|đ|₫)\b/i);
  });
});
