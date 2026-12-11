import type { Condition, Device, Operand, Rule } from '../types';

export interface EvalContext {
  boolOf: (tag: string) => boolean;
  numOf: (tag: string) => number;
}

export function deviceTagMap(devices: Device[]): Map<string, Device> {
  return new Map(devices.map((d) => [d.tag.toLowerCase(), d]));
}

export function isAnalog(device: Device | undefined): boolean {
  return device?.signal === 'AI' || device?.signal === 'AO';
}

function operandNumber(
  operand: Operand,
  ctx: EvalContext,
  devices: Map<string, Device>,
): number {
  if (operand.kind === 'const') return operand.value;
  const device = devices.get(operand.tag.toLowerCase());
  if (isAnalog(device)) return ctx.numOf(operand.tag);
  return ctx.boolOf(operand.tag) ? 1 : 0;
}

export function evalCondition(
  condition: Condition,
  ctx: EvalContext,
  devices: Map<string, Device>,
): boolean {
  switch (condition.kind) {
    case 'truth':
      return ctx.boolOf(condition.tag) === condition.expected;
    case 'compare': {
      const left = operandNumber(condition.left, ctx, devices);
      const right = operandNumber(condition.right, ctx, devices);
      if (!Number.isFinite(left) || !Number.isFinite(right)) return false;
      switch (condition.op) {
        case '>':
          return left > right;
        case '>=':
          return left >= right;
        case '<':
          return left < right;
        case '<=':
          return left <= right;
        case '==':
          return left === right;
        case '!=':
          return left !== right;
        default:
          return false;
      }
    }
    case 'and':
      return condition.items.every((item) => evalCondition(item, ctx, devices));
    case 'or':
      return condition.items.some((item) => evalCondition(item, ctx, devices));
    case 'not':
      return !evalCondition(condition.item, ctx, devices);
    default:
      return false;
  }
}

export function collectTags(condition: Condition, out: Set<string> = new Set()): Set<string> {
  switch (condition.kind) {
    case 'truth':
      out.add(condition.tag);
      break;
    case 'compare':
      if (condition.left.kind === 'device') out.add(condition.left.tag);
      if (condition.right.kind === 'device') out.add(condition.right.tag);
      break;
    case 'and':
    case 'or':
      condition.items.forEach((item) => collectTags(item, out));
      break;
    case 'not':
      collectTags(condition.item, out);
      break;
  }
  return out;
}

export function collectConstants(
  condition: Condition,
  out: Map<string, number[]> = new Map(),
): Map<string, number[]> {
  const add = (tag: string, value: number) => {
    const key = tag.toLowerCase();
    const list = out.get(key) ?? [];
    list.push(value);
    out.set(key, list);
  };
  if (condition.kind === 'compare') {
    if (condition.left.kind === 'device' && condition.right.kind === 'const') {
      add(condition.left.tag, condition.right.value);
    } else if (condition.left.kind === 'const' && condition.right.kind === 'device') {
      add(condition.right.tag, condition.left.value);
    }
  } else if (condition.kind === 'and' || condition.kind === 'or') {
    condition.items.forEach((item) => collectConstants(item, out));
  } else if (condition.kind === 'not') {
    collectConstants(condition.item, out);
  }
  return out;
}

export function formatNumber(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return String(Number(value.toFixed(4)));
}

export function formatDelay(delayMs: number): string {
  if (delayMs <= 0) return 'không trễ';
  if (delayMs % 1000 === 0) return `trễ ${delayMs / 1000} giây`;
  return `trễ ${delayMs} mili giây`;
}

function operandLabel(operand: Operand): string {
  return operand.kind === 'const' ? formatNumber(operand.value) : operand.tag;
}

function conditionText(condition: Condition, groupChild: boolean): string {
  switch (condition.kind) {
    case 'truth':
      return `${condition.tag} ${condition.expected ? 'đang bật' : 'đang tắt'}`;
    case 'compare':
      return `${operandLabel(condition.left)} ${condition.op} ${operandLabel(condition.right)}`;
    case 'and': {
      const text = condition.items.map((item) => conditionText(item, true)).join(' VÀ ');
      return groupChild ? `(${text})` : text;
    }
    case 'or': {
      const text = condition.items.map((item) => conditionText(item, true)).join(' HOẶC ');
      return groupChild ? `(${text})` : text;
    }
    case 'not': {
      const inner = conditionText(condition.item, true);
      return `KHÔNG ${inner}`;
    }
    default:
      return '(điều kiện không hợp lệ)';
  }
}

export function describeCondition(condition: Condition): string {
  return conditionText(condition, false);
}

export function describeAction(rule: Rule, devices: Device[]): string {
  const device = devices.find((d) => d.tag.toLowerCase() === rule.action.tag.toLowerCase());
  if (typeof rule.action.value === 'boolean') {
    return `đặt ${rule.action.tag} = ${rule.action.value ? 'BẬT' : 'TẮT'}`;
  }
  const unit = device?.range?.unit ?? '';
  return `đặt ${rule.action.tag} = ${formatNumber(rule.action.value)}${unit ? ' ' + unit : ''}`;
}

export function describeRule(rule: Rule, devices: Device[]): string {
  return `Nếu ${describeCondition(rule.condition)} thì ${describeAction(
    rule,
    devices,
  )} (ưu tiên ${rule.priority}, ${formatDelay(rule.delayMs)}).`;
}

function stOperand(operand: Operand, devices: Map<string, Device>): string {
  if (operand.kind === 'const') {
    return Number.isInteger(operand.value) ? String(operand.value) : operand.value.toFixed(4);
  }
  const device = devices.get(operand.tag.toLowerCase());
  if (isAnalog(device)) return `${operand.tag}_PV`;
  return `BOOL_TO_INT(${operand.tag})`;
}

export function conditionToST(
  condition: Condition,
  devices: Map<string, Device>,
): string {
  switch (condition.kind) {
    case 'truth':
      return condition.expected ? condition.tag : `NOT ${condition.tag}`;
    case 'compare': {
      const op = condition.op === '==' ? '=' : condition.op === '!=' ? '<>' : condition.op;
      const left = stOperand(condition.left, devices);
      const right = stOperand(condition.right, devices);
      const numericLeft =
        condition.left.kind === 'device' &&
        isAnalog(devices.get(condition.left.tag.toLowerCase()));
      const numericRight =
        condition.right.kind === 'device' &&
        isAnalog(devices.get(condition.right.tag.toLowerCase()));
      const leftWrap = numericLeft || condition.left.kind === 'const' ? left : `INT_TO_REAL(${left})`;
      const rightWrap =
        numericRight || condition.right.kind === 'const' ? right : `INT_TO_REAL(${right})`;
      return `(${leftWrap} ${op} ${rightWrap})`;
    }
    case 'and':
      return `(${condition.items.map((i) => conditionToST(i, devices)).join(' AND ')})`;
    case 'or':
      return `(${condition.items.map((i) => conditionToST(i, devices)).join(' OR ')})`;
    case 'not':
      return `(NOT ${conditionToST(condition.item, devices)})`;
    default:
      return '(FALSE)';
  }
}
