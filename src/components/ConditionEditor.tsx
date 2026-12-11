import type { CompareOp, Condition, Device, Operand } from '../types';
import { newId } from '../lib/project';
import { describeCondition } from '../lib/expr';
import { Term } from './Term';

interface Props {
  condition: Condition;
  devices: Device[];
  onChange: (condition: Condition) => void;
  onRemove?: () => void;
  depth?: number;
}

const OPS: CompareOp[] = ['>', '>=', '<', '<=', '==', '!='];

function firstBooleanDevice(devices: Device[]): Device | undefined {
  return (
    devices.find((d) => d.signal === 'DI') ??
    devices.find((d) => d.signal === 'DO')
  );
}

export function defaultCondition(devices: Device[]): Condition {
  const device = firstBooleanDevice(devices) ?? devices[0];
  if (!device) {
    return { kind: 'truth', id: newId('cond'), tag: '', expected: true };
  }
  if (device.signal === 'DI' || device.signal === 'DO') {
    return { kind: 'truth', id: newId('cond'), tag: device.tag, expected: true };
  }
  return {
    kind: 'compare',
    id: newId('cond'),
    left: { kind: 'device', tag: device.tag },
    op: '>',
    right: { kind: 'const', value: device.range?.min ?? 0 },
  };
}

function newTruth(devices: Device[]): Condition {
  return defaultCondition(devices);
}

function newGroup(kind: 'and' | 'or' | 'not', devices: Device[]): Condition {
  if (kind === 'not') {
    return { kind: 'not', id: newId('cond'), item: newTruth(devices) };
  }
  return { kind, id: newId('cond'), items: [newTruth(devices)] };
}

function defaultOperand(devices: Device[]): Operand {
  const device = devices[0];
  return device
    ? { kind: 'device', tag: device.tag }
    : { kind: 'const', value: 0 };
}

function convertKind(
  condition: Condition,
  kind: Condition['kind'],
  devices: Device[],
): Condition {
  if (condition.kind === kind) return condition;
  if (kind === 'and' || kind === 'or') {
    const items =
      condition.kind === 'and' || condition.kind === 'or'
        ? condition.items
        : [condition];
    return {
      kind,
      id: condition.id,
      items: items.length > 0 ? items : [newTruth(devices)],
    };
  }
  if (kind === 'not') {
    const item =
      condition.kind === 'and' || condition.kind === 'or'
        ? (condition.items[0] ?? newTruth(devices))
        : condition;
    return { kind, id: condition.id, item };
  }
  if (kind === 'truth') {
    const device = firstBooleanDevice(devices) ?? devices[0];
    return {
      kind,
      id: condition.id,
      tag: device?.tag ?? '',
      expected: true,
    };
  }
  return {
    kind: 'compare',
    id: condition.id,
    left: defaultOperand(devices),
    op: '>',
    right: { kind: 'const', value: 0 },
  };
}

function OperandEditor({
  operand,
  devices,
  onChange,
}: {
  operand: Operand;
  devices: Device[];
  onChange: (operand: Operand) => void;
}) {
  return (
    <span className="operand">
      <select
        value={operand.kind}
        onChange={(e) => {
          if (e.target.value === 'const') {
            onChange({ kind: 'const', value: 0 });
          } else {
            onChange(defaultOperand(devices));
          }
        }}
        aria-label="Kiểu toán hạng"
      >
        <option value="device">Thiết bị</option>
        <option value="const">Số</option>
      </select>
      {operand.kind === 'device' ? (
        <select
          value={operand.tag}
          onChange={(e) => onChange({ kind: 'device', tag: e.target.value })}
          aria-label="Chọn thiết bị"
        >
          {devices.length === 0 && <option value="">Chưa có thiết bị</option>}
          {devices.map((device) => (
            <option key={device.id} value={device.tag}>
              {device.tag} ({device.signal})
            </option>
          ))}
        </select>
      ) : (
        <input
          type="number"
          value={operand.value}
          onChange={(e) => onChange({ kind: 'const', value: Number(e.target.value) })}
          aria-label="Giá trị số"
        />
      )}
    </span>
  );
}

export function ConditionEditor({
  condition,
  devices,
  onChange,
  onRemove,
  depth = 0,
}: Props) {
  const nested = depth > 0;
  const booleanDevices = devices.filter(
    (d) => d.signal === 'DI' || d.signal === 'DO',
  );
  const kindOptions =
    condition.kind === 'truth' || condition.kind === 'compare'
      ? [
          { value: 'truth', label: 'Bật/tắt' },
          { value: 'compare', label: 'So sánh số' },
        ]
      : [
          { value: 'and', label: 'TẤT CẢ đúng (VÀ)' },
          { value: 'or', label: 'MỘT điều kiện đúng (HOẶC)' },
          { value: 'not', label: 'KHÔNG (phủ định)' },
        ];

  const childRemove = (index: number) => {
    if (condition.kind !== 'and' && condition.kind !== 'or') return;
    const items = condition.items.filter((_, i) => i !== index);
    if (items.length === 0) return;
    onChange({ ...condition, items });
  };

  return (
    <div className={nested ? 'cond-node cond-node-nested' : 'cond-node'}>
      <div className="cond-head">
        <select
          value={condition.kind}
          onChange={(e) =>
            onChange(convertKind(condition, e.target.value as Condition['kind'], devices))
          }
          aria-label="Kiểu điều kiện"
        >
          {kindOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        {(condition.kind === 'and' || condition.kind === 'or') && (
          <span className="cond-actions">
            <button
              type="button"
              className="btn btn-tiny"
              onClick={() =>
                onChange({
                  ...condition,
                  items: [...condition.items, newTruth(devices)],
                })
              }
            >
              + Điều kiện
            </button>
            <button
              type="button"
              className="btn btn-tiny"
              onClick={() => {
                onChange({ ...condition, items: [...condition.items, newGroup('and', devices)] });
              }}
            >
              + Nhóm VÀ
            </button>
            <button
              type="button"
              className="btn btn-tiny"
              onClick={() => {
                onChange({ ...condition, items: [...condition.items, newGroup('or', devices)] });
              }}
            >
              + Nhóm HOẶC
            </button>
            <button
              type="button"
              className="btn btn-tiny"
              onClick={() => {
                onChange({ ...condition, items: [...condition.items, newGroup('not', devices)] });
              }}
            >
              + KHÔNG
            </button>
          </span>
        )}
        {onRemove && (
          <button
            type="button"
            className="btn btn-tiny btn-danger"
            onClick={onRemove}
            aria-label="Xóa điều kiện này"
          >
            Xóa
          </button>
        )}
      </div>

      {condition.kind === 'truth' && (
        <div className="cond-row">
          <select
            value={condition.tag}
            onChange={(e) => onChange({ ...condition, tag: e.target.value })}
          >
            {booleanDevices.length === 0 && (
              <option value="">Chưa có thiết bị DI/DO</option>
            )}
            {booleanDevices.map((device) => (
              <option key={device.id} value={device.tag}>
                {device.tag} – {device.name}
              </option>
            ))}
          </select>
          <span className="cond-word">đang</span>
          <select
            value={condition.expected ? 'true' : 'false'}
            onChange={(e) =>
              onChange({ ...condition, expected: e.target.value === 'true' })
            }
          >
            <option value="true">BẬT</option>
            <option value="false">TẮT</option>
          </select>
          <span className="hint">
            Tín hiệu <Term name="DI" /> hoặc <Term name="DO" />.
          </span>
        </div>
      )}

      {condition.kind === 'compare' && (
        <div className="cond-row cond-compare">
          <OperandEditor
            operand={condition.left}
            devices={devices}
            onChange={(left) => onChange({ ...condition, left })}
          />
          <select
            value={condition.op}
            onChange={(e) => onChange({ ...condition, op: e.target.value as CompareOp })}
            aria-label="Phép so sánh"
          >
            {OPS.map((op) => (
              <option key={op} value={op}>
                {op}
              </option>
            ))}
          </select>
          <OperandEditor
            operand={condition.right}
            devices={devices}
            onChange={(right) => onChange({ ...condition, right })}
          />
          <span className="hint">
            Giá trị <Term name="AI" /> dùng số thực; DI/DO được tính là 0 hoặc 1.
          </span>
        </div>
      )}

      {(condition.kind === 'and' || condition.kind === 'or') && (
        <div className="cond-children">
          {condition.items.map((item, index) => (
            <ConditionEditor
              key={item.id}
              condition={item}
              devices={devices}
              onChange={(next) =>
                onChange({
                  ...condition,
                  items: condition.items.map((child, i) =>
                    i === index ? next : child,
                  ),
                })
              }
              onRemove={
                condition.items.length > 1 ? () => childRemove(index) : undefined
              }
              depth={depth + 1}
            />
          ))}
        </div>
      )}

      {condition.kind === 'not' && (
        <div className="cond-children">
          <ConditionEditor
            condition={condition.item}
            devices={devices}
            onChange={(item) => onChange({ ...condition, item })}
            depth={depth + 1}
          />
        </div>
      )}

      <div className="cond-preview">{describeCondition(condition)}</div>
    </div>
  );
}
