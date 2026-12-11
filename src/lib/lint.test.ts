import { describe, expect, it } from 'vitest';
import { analyzeProject, type FindingKind } from './lint';
import {
  and,
  button,
  compare,
  digitalOutput,
  estop,
  makeProject,
  makeRule,
  or,
  sensorAI,
  sensorDI,
  truth,
} from '../test/fixtures';

function kinds(project: Parameters<typeof analyzeProject>[0], maxStates?: number): FindingKind[] {
  return analyzeProject(project, maxStates ? { maxStates } : {}).findings.map(
    (finding) => finding.kind,
  );
}

describe('Tab 3 – lệnh ngược nhau', () => {
  it('phát hiện hai luật cùng đúng và ra lệnh BẬT/TẮT khác nhau', () => {
    const x = button('X');
    const out = digitalOutput('OUT', false);
    const project = makeProject(
      [x, out, estop()],
      [
        makeRule({ condition: truth('X'), tag: 'OUT', value: true, priority: 10 }),
        makeRule({ condition: truth('X'), tag: 'OUT', value: false, priority: 20 }),
      ],
    );
    expect(kinds(project)).toContain('conflict');
  });

  it('không báo lỗi khi hai luật loại trừ nhau', () => {
    const x = button('X');
    const out = digitalOutput('OUT', false);
    const project = makeProject(
      [x, out, estop()],
      [
        makeRule({ condition: truth('X'), tag: 'OUT', value: true, priority: 10 }),
        makeRule({ condition: truth('X', false), tag: 'OUT', value: false, priority: 20 }),
      ],
    );
    expect(kinds(project)).not.toContain('conflict');
  });
});

describe('Tab 3 – luật không bao giờ xảy ra', () => {
  it('phát hiện ngưỡng nằm ngoài thang đo', () => {
    const temp = sensorAI('TEMP');
    const out = digitalOutput('OUT', false);
    const project = makeProject(
      [temp, out, estop()],
      [
        makeRule({
          condition: compare('TEMP', '>', 200),
          tag: 'OUT',
          value: true,
        }),
      ],
    );
    expect(kinds(project)).toContain('unreachable');
  });

  it('không báo lỗi khi ngưỡng nằm trong thang đo và có trạng thái đúng', () => {
    const temp = sensorAI('TEMP');
    const out = digitalOutput('OUT', false);
    const project = makeProject(
      [temp, out, estop()],
      [
        makeRule({
          condition: compare('TEMP', '>', 50),
          tag: 'OUT',
          value: true,
        }),
      ],
    );
    expect(kinds(project)).not.toContain('unreachable');
  });
});

describe('Tab 3 – luật thừa', () => {
  it('phát hiện luật luôn bị luật ưu tiên cao hơn cùng hành động che mất', () => {
    const x = button('X');
    const out = digitalOutput('OUT', false);
    const project = makeProject(
      [x, out, estop()],
      [
        makeRule({ condition: truth('X'), tag: 'OUT', value: true, priority: 20 }),
        makeRule({ condition: truth('X'), tag: 'OUT', value: true, priority: 10 }),
      ],
    );
    expect(kinds(project)).toContain('redundant');
  });

  it('không báo luật thừa khi chỉ có một luật tác động', () => {
    const x = button('X');
    const out = digitalOutput('OUT', false);
    const project = makeProject(
      [x, out, estop()],
      [makeRule({ condition: truth('X'), tag: 'OUT', value: true, priority: 20 })],
    );
    expect(kinds(project)).not.toContain('redundant');
  });
});

describe('Tab 3 – bật được nhưng không tắt được', () => {
  it('phát hiện đầu ra chỉ có lệnh BẬT', () => {
    const x = button('X');
    const out = digitalOutput('OUT', false);
    const project = makeProject(
      [x, out, estop()],
      [makeRule({ condition: truth('X'), tag: 'OUT', value: true })],
    );
    expect(kinds(project)).toContain('output-no-off');
  });

  it('không báo lỗi khi có cả lệnh BẬT và TẮT', () => {
    const x = button('X');
    const out = digitalOutput('OUT', false);
    const project = makeProject(
      [x, out, estop()],
      [
        makeRule({ condition: truth('X'), tag: 'OUT', value: true }),
        makeRule({ condition: truth('X', false), tag: 'OUT', value: false }),
      ],
    );
    expect(kinds(project)).not.toContain('output-no-off');
  });
});

describe('Tab 3 – trạng thái kẹt', () => {
  it('phát hiện đầu ra luôn giữ một giá trị trong mọi trạng thái', () => {
    const x = button('X');
    const out = digitalOutput('OUT', false);
    const project = makeProject(
      [x, out, estop()],
      [
        makeRule({
          condition: or(truth('X'), truth('X', false)),
          tag: 'OUT',
          value: true,
        }),
      ],
    );
    expect(kinds(project)).toContain('stuck');
  });

  it('không báo kẹt khi đầu ra có hai giá trị theo đầu vào', () => {
    const x = button('X');
    const out = digitalOutput('OUT', false);
    const project = makeProject(
      [x, out, estop()],
      [
        makeRule({ condition: truth('X'), tag: 'OUT', value: true }),
        makeRule({ condition: truth('X', false), tag: 'OUT', value: false }),
      ],
    );
    expect(kinds(project)).not.toContain('stuck');
  });
});

describe('Tab 3 – dao động', () => {
  it('phát hiện luật dùng chính đầu ra của nó gây bật/tắt liên tục', () => {
    const out = digitalOutput('OUT', false);
    const project = makeProject(
      [out, estop()],
      [
        makeRule({ condition: truth('OUT'), tag: 'OUT', value: false, priority: 10 }),
        makeRule({ condition: truth('OUT', false), tag: 'OUT', value: true, priority: 10 }),
      ],
    );
    expect(kinds(project)).toContain('oscillation');
  });

  it('không báo dao động khi đầu ra chỉ phụ thuộc cảm biến', () => {
    const x = button('X');
    const out = digitalOutput('OUT', false);
    const project = makeProject(
      [x, out, estop()],
      [
        makeRule({ condition: truth('X'), tag: 'OUT', value: true }),
        makeRule({ condition: truth('X', false), tag: 'OUT', value: false }),
      ],
    );
    expect(kinds(project)).not.toContain('oscillation');
  });
});

describe('Tab 3 – dừng khẩn không đưa về an toàn', () => {
  it('áp dụng mặc định an toàn khi đầu ra chưa khai báo', () => {
    const out = digitalOutput('OUT');
    const project = makeProject([out, estop()], []);
    expect(kinds(project)).not.toContain('estop-unsafe');
  });

  it('không báo lỗi khi mọi đầu ra có trạng thái an toàn', () => {
    const out = digitalOutput('OUT', false);
    const project = makeProject([out, estop()], []);
    expect(kinds(project)).not.toContain('estop-unsafe');
  });

  it('báo thiếu dừng khẩn khi dự án không có thiết bị dừng khẩn', () => {
    const x = button('X');
    const out = digitalOutput('OUT', false);
    const project = makeProject(
      [x, out],
      [makeRule({ condition: truth('X'), tag: 'OUT', value: true })],
    );
    expect(kinds(project)).toContain('estop-missing');
  });

  it('không báo thiếu dừng khẩn khi đã khai báo thiết bị dừng khẩn', () => {
    const out = digitalOutput('OUT', false);
    const project = makeProject([out, estop()], []);
    expect(kinds(project)).not.toContain('estop-missing');
  });
});

describe('Tab 3 – cảm biến mâu thuẫn', () => {
  it('phát hiện cảm biến cao và thấp cùng bật mà không có luật xử lý', () => {
    const high = sensorDI('LEVEL_HIGH', 'level');
    const low = sensorDI('LEVEL_LOW', 'level');
    const out = digitalOutput('PUMP', false);
    const project = makeProject([high, low, out, estop()], []);
    expect(kinds(project)).toContain('sensor-conflict');
  });

  it('không báo lỗi khi có luật tham chiếu cả hai cảm biến', () => {
    const high = sensorDI('LEVEL_HIGH', 'level');
    const low = sensorDI('LEVEL_LOW', 'level');
    const out = digitalOutput('PUMP', false);
    const project = makeProject(
      [high, low, out, estop()],
      [
        makeRule({
          condition: and(truth('LEVEL_HIGH'), truth('LEVEL_LOW')),
          tag: 'PUMP',
          value: false,
          priority: 30,
        }),
      ],
    );
    expect(kinds(project)).not.toContain('sensor-conflict');
  });
});

describe('Tab 3 – giới hạn không gian trạng thái', () => {
  it('báo rõ khi chưa duyệt hết không gian trạng thái', () => {
    const project = makeProject(
      [button('A'), button('B'), button('C'), estop()],
      [],
    );
    const result = analyzeProject(project, { maxStates: 4 });
    expect(result.stats.truncated).toBe(true);
    expect(result.stats.statesVisited).toBeLessThanOrEqual(4);
    expect(result.findings.map((finding) => finding.kind)).toContain('state-limit');
  });

  it('không báo giới hạn khi duyệt đủ không gian nhỏ', () => {
    const project = makeProject(
      [button('A'), button('B'), button('C'), estop()],
      [],
    );
    const result = analyzeProject(project, { maxStates: 100 });
    expect(result.stats.truncated).toBe(false);
    expect(result.findings.map((finding) => finding.kind)).not.toContain('state-limit');
  });
});

describe('Tab 3 – đầu ra không được điều khiển', () => {
  it('phát hiện đầu ra không có luật nào', () => {
    const project = makeProject([digitalOutput('OUT', false), estop()], []);
    expect(kinds(project)).toContain('output-uncontrolled');
  });

  it('không báo lỗi khi đầu ra có luật điều khiển', () => {
    const x = button('X');
    const project = makeProject(
      [x, digitalOutput('OUT', false), estop()],
      [makeRule({ condition: truth('X'), tag: 'OUT', value: true })],
    );
    expect(kinds(project)).not.toContain('output-uncontrolled');
  });
});
