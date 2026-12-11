import type { Condition, Device, Project, ReplayTrace, Rule } from '../types';
import { collectConstants, collectTags, evalCondition, type EvalContext } from './expr';

export type FindingKind =
  | 'conflict'
  | 'unreachable'
  | 'redundant'
  | 'duplicate'
  | 'output-no-off'
  | 'output-uncontrolled'
  | 'stuck'
  | 'oscillation'
  | 'estop-missing'
  | 'estop-unsafe'
  | 'sensor-conflict'
  | 'state-limit';

export type FindingSeverity = 'high' | 'medium' | 'low' | 'info';

export interface LintOptions {
  maxStates?: number;
  maxAnalogValues?: number;
  maxIterations?: number;
}

export interface LintStats {
  stateSpaceSize: number;
  statesVisited: number;
  stableStates: number;
  truncated: boolean;
  analogTruncated: boolean;
  maxStates: number;
  maxIterations: number;
  maxAnalogValues: number;
}

export interface LintFinding {
  id: string;
  kind: FindingKind;
  severity: FindingSeverity;
  title: string;
  explanation: string;
  fix: string;
  ruleIds?: string[];
  tags?: string[];
  trace?: ReplayTrace;
}

export interface LintResult {
  findings: LintFinding[];
  stats: LintStats;
  note: string;
}

const SEVERITY_WEIGHT: Record<FindingSeverity, number> = {
  high: 0,
  medium: 1,
  low: 2,
  info: 3,
};

interface Assignment {
  digital: Map<string, boolean>;
  analog: Map<string, number>;
  key: string;
}

interface RuleEval {
  trueRules: Rule[];
  winners: Map<string, Rule>;
  ctx: EvalContext;
}

function makeDeviceMap(devices: Device[]): Map<string, Device> {
  return new Map(devices.map((d) => [d.tag.toLowerCase(), d]));
}

function buildAssignment(
  digitalDevices: Device[],
  analogDevices: Device[],
  mask: number,
  analogValues: Map<string, number>,
): Assignment {
  const digital = new Map<string, boolean>();
  digitalDevices.forEach((device, index) => {
    // Dùng phép chia thay vì dịch bit để không bị giới hạn 32 bit khi có nhiều đầu vào.
    digital.set(device.tag, Math.floor(mask / Math.pow(2, index)) % 2 === 1);
  });
  const analog = new Map(analogValues);
  const parts: string[] = [];
  digitalDevices.forEach((d) => parts.push(`${d.tag}=${digital.get(d.tag) ? 1 : 0}`));
  analogDevices.forEach((d) => parts.push(`${d.tag}=${analog.get(d.tag)}`));
  return { digital, analog, key: parts.join('|') };
}

function makeCtx(
  project: Project,
  assignment: Assignment,
  outputs: Map<string, boolean | number>,
  deviceMap: Map<string, Device>,
): EvalContext {
  return {
    boolOf: (tag: string) => {
      const device = deviceMap.get(tag.toLowerCase());
      if (!device) return false;
      if (device.signal === 'DO') return outputs.get(device.tag) === true;
      if (device.signal === 'AO') {
        const value = outputs.get(device.tag);
        return typeof value === 'number' && value > 0;
      }
      if (device.type === 'estop') return false;
      return assignment.digital.get(device.tag) ?? false;
    },
    numOf: (tag: string) => {
      const device = deviceMap.get(tag.toLowerCase());
      if (!device) return 0;
      if (device.signal === 'DO') return outputs.get(device.tag) === true ? 1 : 0;
      if (device.signal === 'AO') {
        const value = outputs.get(device.tag);
        return typeof value === 'number' ? value : 0;
      }
      if (device.signal === 'AI') return assignment.analog.get(device.tag) ?? 0;
      return assignment.digital.get(device.tag) ? 1 : 0;
    },
  };
}

function evaluateRules(
  project: Project,
  assignment: Assignment,
  outputs: Map<string, boolean | number>,
  deviceMap: Map<string, Device>,
): RuleEval {
  const ctx = makeCtx(project, assignment, outputs, deviceMap);
  const trueRules: Rule[] = [];
  const best = new Map<string, { rule: Rule; index: number }>();
  project.rules.forEach((rule, index) => {
    if (!rule.enabled) return;
    if (!evalCondition(rule.condition, ctx, deviceMap)) return;
    trueRules.push(rule);
    const key = rule.action.tag.toLowerCase();
    const current = best.get(key);
    if (
      !current ||
      rule.priority > current.rule.priority ||
      (rule.priority === current.rule.priority && index < current.index)
    ) {
      best.set(key, { rule, index });
    }
  });
  const winners = new Map<string, Rule>();
  for (const [key, value] of best) winners.set(key, value.rule);
  return { trueRules, winners, ctx };
}

function outputKey(
  outputs: Map<string, boolean | number>,
  outputDevices: Device[],
): string {
  return outputDevices
    .map((device) => `${device.tag}=${String(outputs.get(device.tag))}`)
    .join('|');
}

function seedOutputs(
  outputDevices: Device[],
  mode: 'off' | 'on',
): Map<string, boolean | number> {
  const outputs = new Map<string, boolean | number>();
  for (const device of outputDevices) {
    if (device.signal === 'DO') {
      outputs.set(device.tag, mode === 'on');
    } else {
      outputs.set(
        device.tag,
        mode === 'on' ? (device.range?.max ?? 100) : (device.range?.min ?? 0),
      );
    }
  }
  return outputs;
}

function assignmentToTrace(assignment: Assignment, note: string): ReplayTrace {
  const inputs: ReplayTrace['inputs'] = [];
  for (const [tag, on] of assignment.digital) inputs.push({ tag, on });
  for (const [tag, value] of assignment.analog) inputs.push({ tag, value });
  return { inputs, note };
}

function conditionKey(condition: Condition): string {
  switch (condition.kind) {
    case 'truth':
      return `truth:${condition.tag.toLowerCase()}:${condition.expected}`;
    case 'compare':
      return `cmp:${condition.left.kind === 'const' ? condition.left.value : condition.left.tag.toLowerCase()}:${condition.op}:${
        condition.right.kind === 'const' ? condition.right.value : condition.right.tag.toLowerCase()
      }`;
    case 'and':
      return `and(${condition.items.map(conditionKey).join(',')})`;
    case 'or':
      return `or(${condition.items.map(conditionKey).join(',')})`;
    case 'not':
      return `not(${conditionKey(condition.item)})`;
    default:
      return 'unknown';
  }
}

interface AnalogPlan {
  device: Device;
  values: number[];
  truncated: boolean;
}

function planAnalogValues(device: Device, thresholds: number[], maxValues: number): AnalogPlan {
  const min = device.range?.min ?? 0;
  const max = device.range?.max ?? 100;
  const clamped = thresholds
    .filter((value) => Number.isFinite(value))
    .map((value) => Math.min(max, Math.max(min, value)));
  const set = new Set<number>([min, max, ...clamped]);
  const sorted = [...set].sort((a, b) => a - b);
  const withMidpoints = new Set<number>(sorted);
  for (let i = 1; i < sorted.length; i += 1) {
    withMidpoints.add((sorted[i - 1] + sorted[i]) / 2);
  }
  if (clamped.length === 0 && sorted.length === 2) {
    withMidpoints.add((min + max) / 2);
  }
  let values = [...withMidpoints].sort((a, b) => a - b);
  let truncated = false;
  if (values.length > maxValues) {
    truncated = true;
    const selected: number[] = [];
    for (let i = 0; i < maxValues; i += 1) {
      const index =
        maxValues === 1
          ? 0
          : Math.round((i * (values.length - 1)) / (maxValues - 1));
      selected.push(values[index]);
    }
    values = [...new Set(selected)].sort((a, b) => a - b);
  }
  return { device, values, truncated };
}

function* analogCombinations(
  plans: AnalogPlan[],
  index = 0,
  current: Map<string, number> = new Map(),
): Generator<Map<string, number>> {
  if (index >= plans.length) {
    yield new Map(current);
    return;
  }
  const plan = plans[index];
  for (const value of plan.values) {
    current.set(plan.device.tag, value);
    yield* analogCombinations(plans, index + 1, current);
    current.delete(plan.device.tag);
  }
}

function polarity(device: Device): { base: string; high: boolean } | null {
  if (device.signal !== 'DI' || device.type !== 'sensor') return null;
  const match = /^(.*?)_(HIGH|FULL|LOW|EMPTY)$/.exec(device.tag.toUpperCase());
  if (!match) return null;
  const base = match[1];
  if (!base) return null;
  return { base, high: match[2] === 'HIGH' || match[2] === 'FULL' };
}

export function analyzeProject(project: Project, options: LintOptions = {}): LintResult {
  const maxStates = options.maxStates ?? 8000;
  const maxAnalogValues = options.maxAnalogValues ?? 8;
  const maxIterations = options.maxIterations ?? 12;

  const deviceMap = makeDeviceMap(project.devices);
  const estops = project.devices.filter((d) => d.type === 'estop');
  const inputDevices = project.devices.filter(
    (d) => (d.signal === 'DI' || d.signal === 'AI') && d.type !== 'estop',
  );
  const digitalDevices = inputDevices.filter((d) => d.signal === 'DI');
  const analogDevices = inputDevices.filter((d) => d.signal === 'AI');
  const outputDevices = project.devices.filter(
    (d) => d.signal === 'DO' || d.signal === 'AO',
  );

  const thresholdMap = new Map<string, number[]>();
  for (const rule of project.rules) {
    if (!rule.enabled) continue;
    collectConstants(rule.condition, thresholdMap);
  }
  const analogPlans: AnalogPlan[] = analogDevices.map((device) => {
    const thresholds = thresholdMap.get(device.tag.toLowerCase()) ?? [];
    return planAnalogValues(device, thresholds, maxAnalogValues);
  });
  const analogTruncated = analogPlans.some((plan) => plan.truncated);

  let stateSpaceSize = Math.pow(2, digitalDevices.length);
  for (const plan of analogPlans) stateSpaceSize *= plan.values.length;
  const truncated = stateSpaceSize > maxStates;

  const trueStates = new Map<string, Set<string>>();
  const shadowedStates = new Map<string, Set<string>>();
  const everTrue = new Set<string>();
  const stableValues = new Map<string, Set<string>>();
  const commandedValues = new Map<string, Set<string>>();
  const conflicts = new Map<
    string,
    { outputTag: string; a: Rule; b: Rule; trace: ReplayTrace }
  >();
  const outputNoOff = new Map<
    string,
    { device: Device; onRules: Rule[]; trace: ReplayTrace }
  >();
  const onTraceSamples = new Map<string, ReplayTrace>();
  const uncontrolled = new Map<string, Device>();
  const oscillations: Array<{ trace: ReplayTrace; cycle: string }> = [];
  const sensorConflictSamples = new Map<
    string,
    { a: Device; b: Device; trace: ReplayTrace }
  >();
  const stateLimitSamples: ReplayTrace[] = [];

  const allSet = <T>(map: Map<string, Set<T>>, key: string): Set<T> => {
    let set = map.get(key);
    if (!set) {
      set = new Set<T>();
      map.set(key, set);
    }
    return set;
  };

  let statesVisited = 0;
  let stableStates = 0;
  let stoppedEarly = false;

  const knownRuleIds = new Set(project.rules.filter((r) => r.enabled).map((r) => r.id));

  const sensorPairs: Array<{ a: Device; b: Device }> = [];
  for (let i = 0; i < project.devices.length; i += 1) {
    for (let j = i + 1; j < project.devices.length; j += 1) {
      const a = project.devices[i];
      const b = project.devices[j];
      const pa = polarity(a);
      const pb = polarity(b);
      if (!pa || !pb) continue;
      if (pa.base !== pb.base || pa.high === pb.high) continue;
      if (a.measurement && b.measurement && a.measurement !== b.measurement) continue;
      sensorPairs.push({ a, b });
    }
  }
  const sensorPairHandled = new Map<string, boolean>();
  for (const pair of sensorPairs) {
    const key = `${pair.a.tag}|${pair.b.tag}`;
    const handled = project.rules.some((rule) => {
      if (!rule.enabled) return false;
      const tags = [...collectTags(rule.condition)].map((t) => t.toLowerCase());
      return (
        tags.includes(pair.a.tag.toLowerCase()) && tags.includes(pair.b.tag.toLowerCase())
      );
    });
    sensorPairHandled.set(key, handled);
  }

  outer: for (const analogCombo of analogCombinations(analogPlans)) {
    const digitalLimit = Math.pow(2, digitalDevices.length);
    for (let mask = 0; mask < digitalLimit; mask += 1) {
      if (statesVisited >= maxStates) {
        stoppedEarly = true;
        break outer;
      }
      statesVisited += 1;
      const assignment = buildAssignment(
        digitalDevices,
        analogDevices,
        mask,
        analogCombo,
      );

      for (const mode of ['off', 'on'] as const) {
        let current = seedOutputs(outputDevices, mode);
        const seen = new Set<string>();
        seen.add(outputKey(current, outputDevices));
        const cycle: string[] = [outputKey(current, outputDevices)];
        let stable: Map<string, boolean | number> | null = null;
        let oscillated = false;

        for (let iteration = 0; iteration < maxIterations; iteration += 1) {
          const evaluated = evaluateRules(project, assignment, current, deviceMap);
          for (const rule of evaluated.trueRules) {
            everTrue.add(rule.id);
            allSet(commandedValues, rule.action.tag.toLowerCase()).add(
              String(rule.action.value),
            );
          }
          const next = new Map(current);
          for (const [key, rule] of evaluated.winners) {
            const device = deviceMap.get(key);
            if (device) next.set(device.tag, rule.action.value);
          }
          const nextKey = outputKey(next, outputDevices);
          if (nextKey === outputKey(current, outputDevices)) {
            stable = next;
            break;
          }
          if (seen.has(nextKey)) {
            oscillated = true;
            cycle.push(nextKey);
            break;
          }
          seen.add(nextKey);
          cycle.push(nextKey);
          current = next;
        }

        if (oscillated) {
          oscillations.push({
            trace: assignmentToTrace(
              assignment,
              'Các đầu vào dưới đây làm đầu ra đổi trạng thái liên tục.',
            ),
            cycle: cycle.slice(0, 6).join(' → '),
          });
          continue;
        }
        if (!stable) {
          oscillations.push({
            trace: assignmentToTrace(
              assignment,
              'Không tìm được trạng thái ổn định sau số vòng lặp cho phép.',
            ),
            cycle: cycle.slice(0, 6).join(' → '),
          });
          continue;
        }

        stableStates += 1;
        const stateKey = `${assignment.key}||${outputKey(stable, outputDevices)}`;
        const evaluated = evaluateRules(project, assignment, stable, deviceMap);

        for (const rule of evaluated.trueRules) {
          if (rule.action.value === true) {
            const key = rule.action.tag.toLowerCase();
            if (!onTraceSamples.has(key)) {
              onTraceSamples.set(
                key,
                assignmentToTrace(
                  assignment,
                  `Trạng thái này làm luật "${rule.name}" ra lệnh BẬT cho ${rule.action.tag}.`,
                ),
              );
            }
          }
        }

        for (const output of outputDevices) {
          const value = stable.get(output.tag);
          allSet(stableValues, output.tag.toLowerCase()).add(String(value));
        }

        for (const rule of evaluated.trueRules) {
          allSet(trueStates, rule.id).add(stateKey);
        }

        for (const rule of evaluated.trueRules) {
          const shadow = evaluated.trueRules.some(
            (other) =>
              other.id !== rule.id &&
              other.priority > rule.priority &&
              other.action.tag.toLowerCase() === rule.action.tag.toLowerCase() &&
              String(other.action.value) === String(rule.action.value),
          );
          if (shadow) allSet(shadowedStates, rule.id).add(stateKey);
        }

        for (const device of outputDevices) {
          if (device.signal !== 'DO') continue;
          const trueRules = evaluated.trueRules.filter(
            (rule) => rule.action.tag.toLowerCase() === device.tag.toLowerCase(),
          );
          const hasOn = trueRules.some((rule) => rule.action.value === true);
          const hasOff = trueRules.some((rule) => rule.action.value === false);
          if (hasOn && hasOff) {
            const onRule = trueRules.find((rule) => rule.action.value === true);
            const offRule = trueRules.find((rule) => rule.action.value === false);
            if (onRule && offRule) {
              const a = onRule.id < offRule.id ? onRule : offRule;
              const b = onRule.id < offRule.id ? offRule : onRule;
              const key = `${device.tag}|${a.id}|${b.id}`;
              if (!conflicts.has(key)) {
                conflicts.set(key, {
                  outputTag: device.tag,
                  a,
                  b,
                  trace: assignmentToTrace(
                    assignment,
                    `Trạng thái này làm hai luật ra lệnh ngược nhau cho ${device.tag}.`,
                  ),
                });
              }
            }
          }
        }

        for (const pair of sensorPairs) {
          const key = `${pair.a.tag}|${pair.b.tag}`;
          if (sensorPairHandled.get(key)) continue;
          const aOn = assignment.digital.get(pair.a.tag) ?? false;
          const bOn = assignment.digital.get(pair.b.tag) ?? false;
          if (aOn && bOn && !sensorConflictSamples.has(key)) {
            sensorConflictSamples.set(key, {
              a: pair.a,
              b: pair.b,
              trace: assignmentToTrace(
                assignment,
                `Hai cảm biến ${pair.a.tag} và ${pair.b.tag} cùng báo mâu thuẫn nhưng không có luật xử lý.`,
              ),
            });
          }
        }

        if (truncated && stateLimitSamples.length < 1) {
          stateLimitSamples.push(
            assignmentToTrace(assignment, 'Ví dụ một trạng thái đã duyệt trước khi chạm giới hạn.'),
          );
        }
      }
    }
  }

  const findings: LintFinding[] = [];

  for (const conflict of conflicts.values()) {
    findings.push({
      id: `conflict-${conflict.outputTag}-${conflict.a.id}-${conflict.b.id}`,
      kind: 'conflict',
      severity: 'high',
      title: `${conflict.outputTag}: hai luật ra lệnh ngược nhau`,
      explanation: `Luật "${conflict.a.name}" và "${conflict.b.name}" có thể cùng đúng và ra lệnh BẬT/TẮT khác nhau cho ${conflict.outputTag}. Bộ mô phỏng chọn luật ưu tiên cao hơn, nhưng hành vi phụ thuộc thứ tự/ưu tiên dễ gây lỗi khó hiểu.`,
      fix: `Sửa điều kiện để hai luật không cùng đúng, hoặc gộp thành một luật có thứ tự ưu tiên rõ ràng. Nếu chủ đích ưu tiên, hãy đặt điều kiện loại trừ (ví dụ thêm NOT) và ghi chú.`,
      ruleIds: [conflict.a.id, conflict.b.id],
      tags: [conflict.outputTag],
      trace: conflict.trace,
    });
  }

  for (const rule of project.rules) {
    if (!rule.enabled) continue;
    const trueCount = trueStates.get(rule.id)?.size ?? 0;
    if (!everTrue.has(rule.id)) {
      const tags = collectTags(rule.condition);
      const dependsOnEstop = [...tags].some((tag) => {
        const device = deviceMap.get(tag.toLowerCase());
        return device?.type === 'estop';
      });
      findings.push({
        id: `unreachable-${rule.id}`,
        kind: 'unreachable',
        severity: 'medium',
        title: `Luật không bao giờ xảy ra: "${rule.name}"`,
        explanation: dependsOnEstop
          ? 'Luật phụ thuộc nút dừng khẩn, nhưng dừng khẩn luôn thắng và vô hiệu mọi luật nên hành động này không bao giờ được áp dụng.'
          : 'Trong không gian trạng thái đã duyệt, điều kiện của luật không bao giờ đúng. Luật này không có tác dụng (có thể do điều kiện mâu thuẫn hoặc ngưỡng nằm ngoài thang đo).',
        fix: 'Kiểm tra lại ngưỡng, phép so sánh và các điều kiện AND/OR. Nếu luật chỉ để dự phòng, hãy tắt nó để tránh nhầm lẫn.',
        ruleIds: [rule.id],
        tags: [...tags],
      });
    } else if (trueCount > 0) {
      const shadowedCount = shadowedStates.get(rule.id)?.size ?? 0;
      if (shadowedCount >= trueCount) {
        findings.push({
          id: `redundant-${rule.id}`,
          kind: 'redundant',
          severity: 'low',
          title: `Luật thừa: "${rule.name}"`,
          explanation:
            'Mọi trạng thái làm luật này đúng đều đã có một luật khác cùng hành động, cùng thiết bị và ưu tiên cao hơn. Luật này không bao giờ thắng.',
          fix: 'Xóa luật thừa, hoặc tăng ưu tiên/sửa hành động nếu thực sự muốn nó có tác dụng.',
          ruleIds: [rule.id],
          tags: [rule.action.tag],
        });
      }
    }
  }

  const duplicateGroups = new Map<string, Rule[]>();
  for (const rule of project.rules) {
    if (!rule.enabled) continue;
    const key = `${rule.action.tag.toLowerCase()}|${String(rule.action.value)}|${
      rule.priority
    }|${rule.delayMs}|${conditionKey(rule.condition)}`;
    const list = duplicateGroups.get(key) ?? [];
    list.push(rule);
    duplicateGroups.set(key, list);
  }
  for (const group of duplicateGroups.values()) {
    if (group.length < 2) continue;
    const ids = group.map((rule) => rule.id);
    findings.push({
      id: `duplicate-${ids.join('-')}`,
      kind: 'duplicate',
      severity: 'low',
      title: `Có ${group.length} luật trùng nhau cho ${group[0].action.tag}`,
      explanation: `Các luật ${ids.join(', ')} có cùng điều kiện, cùng hành động và cùng ưu tiên. Chỉ luật đứng trước có tác dụng, các luật sau là thừa.`,
      fix: 'Giữ lại một luật và xóa các bản trùng, hoặc đổi điều kiện/ưu tiên nếu cần hành vi khác.',
      ruleIds: ids,
      tags: [group[0].action.tag],
    });
  }

  for (const device of outputDevices) {
    const commanded = commandedValues.get(device.tag.toLowerCase()) ?? new Set<string>();
    if (device.signal === 'DO') {
      if (commanded.size === 0) {
        uncontrolled.set(device.tag, device);
      } else if (commanded.has('true') && !commanded.has('false')) {
        const onRules = project.rules.filter(
          (rule) =>
            rule.enabled &&
            rule.action.tag.toLowerCase() === device.tag.toLowerCase() &&
            rule.action.value === true,
        );
        outputNoOff.set(device.tag, {
          device,
          onRules,
          trace:
            onTraceSamples.get(device.tag.toLowerCase()) ??
            assignmentToTrace(
              { digital: new Map(), analog: new Map(), key: '' },
              `Thiết bị ${device.tag} chỉ có lệnh BẬT, không có lệnh TẮT.`,
            ),
        });
      }
    } else if (commanded.size === 0) {
      uncontrolled.set(device.tag, device);
    }
  }

  for (const item of outputNoOff.values()) {
    findings.push({
      id: `no-off-${item.device.tag}`,
      kind: 'output-no-off',
      severity: 'high',
      title: `${item.device.tag}: bật được nhưng không tắt được`,
      explanation:
        'Có ít nhất một luật ra lệnh BẬT cho đầu ra này, nhưng không có luật nào ra lệnh TẮT. Bộ mô phỏng giữ trạng thái cuối, nên đầu ra có thể kẹt ở BẬT kể cả khi điều kiện đã hết. Dừng khẩn chỉ là lớp bảo vệ cuối, không thay thế logic tắt bình thường.',
      fix: `Thêm luật đặt ${item.device.tag} = TẮT cho điều kiện kết thúc (ví dụ mức cao, hết vật, nhiệt độ thấp). Đảm bảo luật tắt có ưu tiên phù hợp.`,
      ruleIds: item.onRules.map((rule) => rule.id),
      tags: [item.device.tag],
    });
  }

  for (const device of uncontrolled.values()) {
    findings.push({
      id: `uncontrolled-${device.tag}`,
      kind: 'output-uncontrolled',
      severity: 'medium',
      title: `${device.tag}: đầu ra không được điều khiển`,
      explanation:
        'Không có luật nào ra lệnh cho đầu ra này. Nó chỉ giữ giá trị khởi tạo/an toàn và không đổi theo cảm biến.',
      fix: 'Thêm luật điều khiển hoặc tắt thiết bị khỏi mô hình nếu không dùng.',
      tags: [device.tag],
    });
  }

  for (const device of outputDevices) {
    const values = stableValues.get(device.tag.toLowerCase());
    const commanded = commandedValues.get(device.tag.toLowerCase());
    if (!values || !commanded) continue;
    if (values.size === 1 && commanded.size > 0) {
      findings.push({
        id: `stuck-${device.tag}`,
        kind: 'stuck',
        severity: 'medium',
        title: `${device.tag}: trạng thái kẹt`,
        explanation: `Trong mọi trạng thái ổn định đã duyệt, ${device.tag} luôn giữ một giá trị duy nhất. Có thể do điều kiện luôn đúng, ưu tiên chèn, hoặc thiếu luật thay đổi.`,
        fix: 'Kiểm tra ngưỡng/điều kiện của các luật tác động lên đầu ra này; đảm bảo có ít nhất hai trạng thái đầu ra khác nhau khi đầu vào thay đổi.',
        tags: [device.tag],
      });
    }
  }

  if (oscillations.length > 0) {
    const first = oscillations[0];
    findings.push({
      id: 'oscillation',
      kind: 'oscillation',
      severity: 'high',
      title: 'Dao động bật/tắt liên tục hoặc không ổn định',
      explanation: `Có ${oscillations.length} tổ hợp đầu vào làm đầu ra không đạt trạng thái ổn định trong ${maxIterations} vòng. Chuỗi ví dụ: ${first.cycle}. Nguyên nhân thường do luật dùng chính đầu ra của nó, hoặc hai luật ưu tiên bằng nhau đối nghịch nhau.`,
      fix: 'Phá vòng phản hồi: dùng cảm biến thay vì trạng thái đầu ra, hoặc thêm ưu tiên/trễ để chọn trạng thái thắng rõ ràng. Kiểm tra lại các luật có điều kiện phụ thuộc đầu ra.',
      trace: first.trace,
    });
  }

  if (estops.length === 0) {
    findings.push({
      id: 'estop-missing',
      kind: 'estop-missing',
      severity: 'high',
      title: 'Chưa có thiết bị dừng khẩn',
      explanation:
        'Dự án không khai báo nút dừng khẩn. Không có thiết bị nào để đưa hệ thống về trạng thái an toàn khi có nguy hiểm. Trong thực tế, mạch dừng khẩn phải là phần cứng an toàn.',
      fix: 'Thêm thiết bị loại "Dừng khẩn" với tín hiệu DI. Thiết kế mạch dừng khẩn thật bằng phần cứng an toàn, không chỉ phần mềm.',
    });
  } else {
    for (const device of outputDevices) {
      const missing =
        device.signal === 'DO'
          ? device.safeState === undefined
          : device.safeValue === undefined;
      if (missing) {
        findings.push({
          id: `estop-unsafe-${device.tag}`,
          kind: 'estop-unsafe',
          severity: 'high',
          title: `Dừng khẩn không đưa ${device.tag} về trạng thái an toàn`,
          explanation: `${device.tag} chưa khai báo ${
            device.signal === 'DO' ? 'trạng thái an toàn (TẮT/BẬT)' : 'giá trị an toàn'
          }, nên khi dừng khẩn hệ thống không biết phải đặt về đâu và có thể giữ nguyên trạng thái nguy hiểm.`,
          fix: `Khai báo ${
            device.signal === 'DO' ? 'trạng thái an toàn' : 'giá trị an toàn'
          } cho ${device.tag} trong tab 2. Thông thường đầu ra nguy hiểm phải về TẮT/0.`,
          tags: [device.tag],
        });
      }
    }
  }

  for (const sample of sensorConflictSamples.values()) {
    findings.push({
      id: `sensor-conflict-${sample.a.tag}-${sample.b.tag}`,
      kind: 'sensor-conflict',
      severity: 'medium',
      title: `Cảm biến mâu thuẫn: ${sample.a.tag} và ${sample.b.tag} cùng bật`,
      explanation:
        'Hai cảm biến mang nghĩa cao/thấp của cùng một đại lượng có thể cùng báo BẬT (ví dụ phao cao và phao thấp cùng đóng), nhưng không có luật nào tham chiếu cả hai để xử lý. Hệ thống sẽ xử lý như trạng thái bình thường và có thể ra lệnh sai.',
      fix: 'Thêm luật ưu tiên cao xử lý khi cả hai cảm biến cùng bật (ví dụ dừng bơm, báo lỗi cảm biến), hoặc kiểm tra lại logic/cách đặt tag.',
      tags: [sample.a.tag, sample.b.tag],
      trace: sample.trace,
    });
  }

  if (truncated || analogTruncated) {
    findings.push({
      id: 'state-limit',
      kind: 'state-limit',
      severity: 'info',
      title: 'Chưa duyệt hết không gian trạng thái',
      explanation: `Không gian lý thuyết có ${Math.round(stateSpaceSize).toLocaleString(
        'vi-VN',
      )} tổ hợp; web chỉ duyệt tối đa ${maxStates.toLocaleString('vi-VN')} tổ hợp và tối đa ${maxAnalogValues} giá trị mỗi cảm biến tương tự${
        analogTruncated ? ' (một số ngưỡng đã bị lược bớt)' : ''
      }. Các kết quả trên chỉ đúng trong phần đã duyệt, chưa kết luận cho toàn bộ hệ thống.`,
      fix: 'Giảm số cảm biến/ngưỡng cần phân tích, hoặc tăng giới hạn trong mã nguồn nếu máy đủ mạnh. Luôn kiểm tra lại bằng kỹ sư và thử nghiệm thực tế.',
      trace: stateLimitSamples[0],
    });
  }

  findings.sort((a, b) => {
    const severity = SEVERITY_WEIGHT[a.severity] - SEVERITY_WEIGHT[b.severity];
    if (severity !== 0) return severity;
    return a.title.localeCompare(b.title, 'vi');
  });

  return {
    findings,
    stats: {
      stateSpaceSize,
      statesVisited,
      stableStates,
      truncated: truncated || stoppedEarly,
      analogTruncated,
      maxStates,
      maxIterations,
      maxAnalogValues,
    },
    note:
      'Tab 3 xét logic ổn định của luật, bỏ qua thời gian trễ và không mô phỏng thời gian thực. Dừng khẩn được kiểm tra riêng. Kết quả chỉ là gợi ý để học, cần kỹ sư duyệt.',
  };
}
