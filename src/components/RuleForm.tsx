import { useMemo, useState } from 'react';
import type { Condition, Rule } from '../types';
import { newId } from '../lib/project';
import {
  collectTags,
  describeRule,
  deviceTagMap,
} from '../lib/expr';
import { ConditionEditor, defaultCondition } from './ConditionEditor';
import { Term } from './Term';

interface Props {
  initial: Rule | null;
  devices: import('../types').Device[];
  onSave: (rule: Rule) => void;
  onCancel: () => void;
}

function defaultActionValue(
  tag: string,
  devices: import('../types').Device[],
): boolean | number {
  const device = devices.find((d) => d.tag.toLowerCase() === tag.toLowerCase());
  if (device?.signal === 'AO') return device.range?.min ?? 0;
  return false;
}

function blankRule(devices: import('../types').Device[]): Rule {
  const outputs = devices.filter((d) => d.signal === 'DO' || d.signal === 'AO');
  const target = outputs[0]?.tag ?? '';
  return {
    id: newId('rule'),
    name: '',
    condition: defaultCondition(devices),
    action: { tag: target, value: defaultActionValue(target, devices) },
    priority: 10,
    delayMs: 0,
    enabled: true,
  };
}

export function RuleForm({ initial, devices, onSave, onCancel }: Props) {
  const [draft, setDraft] = useState<Rule>(() =>
    initial
      ? {
          ...initial,
          condition: JSON.parse(JSON.stringify(initial.condition)) as Condition,
          action: { ...initial.action },
        }
      : blankRule(devices),
  );
  const [errors, setErrors] = useState<string[]>([]);
  const outputs = useMemo(
    () => devices.filter((d) => d.signal === 'DO' || d.signal === 'AO'),
    [devices],
  );
  const target = devices.find(
    (d) => d.tag.toLowerCase() === draft.action.tag.toLowerCase(),
  );

  const patch = (part: Partial<Rule>) => setDraft((current) => ({ ...current, ...part }));

  const submit = () => {
    const list: string[] = [];
    if (draft.name.trim() === '') list.push('Cần nhập tên luật (một câu ngắn dễ hiểu).');
    if (!target) {
      list.push('Cần chọn thiết bị đầu ra cho hành động.');
    } else if (target.signal !== 'DO' && target.signal !== 'AO') {
      list.push('Chỉ được ra lệnh cho thiết bị đầu ra DO/AO.');
    }
    if (!Number.isInteger(draft.priority) || draft.priority < 0 || draft.priority > 999) {
      list.push('Độ ưu tiên phải là số nguyên từ 0 đến 999.');
    }
    if (!Number.isInteger(draft.delayMs) || draft.delayMs < 0 || draft.delayMs > 86_400_000) {
      list.push('Thời gian trễ phải là số nguyên mili giây từ 0 đến 86400000.');
    }
    if (typeof draft.action.value === 'boolean' && target?.signal === 'AO') {
      list.push('Thiết bị AO cần giá trị số, không phải BẬT/TẮT.');
    }
    if (typeof draft.action.value === 'number' && target?.signal === 'DO') {
      list.push('Thiết bị DO cần giá trị BẬT/TẮT, không phải số.');
    }
    if (target?.signal === 'AO' && typeof draft.action.value === 'number') {
      if (!Number.isFinite(draft.action.value)) {
        list.push('Giá trị đặt cho AO phải là số.');
      } else if (
        target.range &&
        (draft.action.value < target.range.min || draft.action.value > target.range.max)
      ) {
        list.push(
          `Giá trị đặt phải nằm trong thang đo ${target.range.min}–${target.range.max} ${target.range.unit}.`,
        );
      }
    }

    const tagMap = deviceTagMap(devices);
    const tags = collectTags(draft.condition);
    for (const tag of tags) {
      if (!tagMap.has(tag.toLowerCase())) {
        list.push(`Điều kiện đang dùng thiết bị không tồn tại: ${tag}.`);
      }
    }
    const checkOperands = (condition: Condition) => {
      if (condition.kind === 'compare') {
        if (condition.left.kind === 'device' && !tagMap.has(condition.left.tag.toLowerCase())) {
          list.push(`Toán hạng không tồn tại: ${condition.left.tag}.`);
        }
        if (condition.right.kind === 'device' && !tagMap.has(condition.right.tag.toLowerCase())) {
          list.push(`Toán hạng không tồn tại: ${condition.right.tag}.`);
        }
      } else if (condition.kind === 'and' || condition.kind === 'or') {
        condition.items.forEach(checkOperands);
      } else if (condition.kind === 'not') {
        checkOperands(condition.item);
      }
    };
    checkOperands(draft.condition);
    if (tags.size === 0 && draft.condition.kind !== 'compare') {
      list.push('Điều kiện chưa có thiết bị nào.');
    }

    if (list.length > 0) {
      setErrors(list);
      return;
    }
    onSave({
      ...draft,
      name: draft.name.trim(),
      action: { ...draft.action },
    });
  };

  const previewRule: Rule = {
    ...draft,
    name: draft.name || '(chưa đặt tên)',
  };

  return (
    <section className="card form-card" aria-label="Form luật">
      <div className="card-head">
        <h2>{initial ? 'Sửa luật' : 'Thêm luật'}</h2>
        <p className="muted small">
          Luật là điều kiện logic, không phải code. <Term name="ST" /> sẽ được sinh từ
          đúng mô hình này.
        </p>
      </div>
      <div className="grid grid-2">
        <label className="field">
          <span>Tên luật</span>
          <input
            value={draft.name}
            onChange={(e) => patch({ name: e.target.value })}
            placeholder="Bơm chạy khi mức thấp"
          />
        </label>
        <label className="field">
          <span>Thiết bị nhận lệnh</span>
          <select
            value={draft.action.tag}
            onChange={(e) => {
              const tag = e.target.value;
              patch({ action: { tag, value: defaultActionValue(tag, devices) } });
            }}
          >
            {outputs.length === 0 && <option value="">Chưa có đầu ra DO/AO</option>}
            {outputs.map((device) => (
              <option key={device.id} value={device.tag}>
                {device.tag} – {device.name} ({device.signal})
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Hành động</span>
          {target?.signal === 'AO' ? (
            <input
              type="number"
              value={typeof draft.action.value === 'number' ? draft.action.value : 0}
              onChange={(e) =>
                patch({ action: { ...draft.action, value: Number(e.target.value) } })
              }
            />
          ) : (
            <select
              value={draft.action.value === true ? 'true' : 'false'}
              onChange={(e) =>
                patch({ ...draft, action: { ...draft.action, value: e.target.value === 'true' } })
              }
            >
              <option value="true">BẬT</option>
              <option value="false">TẮT</option>
            </select>
          )}
        </label>
        <label className="field">
          <span>Độ ưu tiên (số lớn thắng)</span>
          <input
            type="number"
            min={0}
            max={999}
            value={draft.priority}
            onChange={(e) => patch({ priority: Number(e.target.value) })}
          />
        </label>
        <label className="field">
          <span>Trễ trước khi hành động (mili giây)</span>
          <input
            type="number"
            min={0}
            step={100}
            value={draft.delayMs}
            onChange={(e) => patch({ delayMs: Number(e.target.value) })}
          />
        </label>
        <label className="check check-inline">
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(e) => patch({ enabled: e.target.checked })}
          />
          <span>Luật đang bật</span>
        </label>
      </div>

      <div className="cond-block">
        <h3>Điều kiện</h3>
        <ConditionEditor
          condition={draft.condition}
          devices={devices}
          onChange={(condition) => patch({ condition })}
        />
      </div>

      <div className="sentence">{describeRule(previewRule, devices)}</div>

      {errors.length > 0 && (
        <div className="inline-error" role="alert">
          {errors.map((error) => (
            <div key={error}>{error}</div>
          ))}
        </div>
      )}

      <div className="form-actions">
        <button type="button" className="btn btn-primary" onClick={submit}>
          Lưu luật
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Hủy
        </button>
      </div>
    </section>
  );
}
