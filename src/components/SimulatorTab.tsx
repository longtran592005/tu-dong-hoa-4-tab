import { useEffect, useMemo, useRef, useState } from 'react';
import type { Device, FaultKind, Project, ReplayTrace, Rule } from '../types';
import { DISCLAIMER } from '../types';
import {
  initSim,
  resetEstop,
  replaySim,
  SCAN_MS,
  setSimFault,
  setSimInput,
  simScan,
  type SimState,
} from '../lib/sim';
import { allocateSignals } from '../lib/signals';
import { estopTripped, safeAOValue, safeDOValue } from '../lib/safety';
import { describeRule } from '../lib/expr';
import {
  analogActions,
  generateST,
  outputDiagrams,
  signalCsv,
} from '../lib/stcodegen';
import { thatReferencedTag } from '../lib/edit';
import { downloadText, slugifyFilename } from '../lib/download';
import { DeviceForm } from './DeviceForm';
import { RuleForm } from './RuleForm';
import { SignalTable, StateDiagram } from './SignalTable';
import { Term } from './Term';
import { Disclaimer } from './Disclaimer';

interface Props {
  project: Project;
  replay: { trace: ReplayTrace; key: number } | null;
  onSaveDevice: (device: Device) => void;
  onDeleteDevice: (id: string) => void;
  onSaveRule: (rule: Rule) => void;
  onDeleteRule: (id: string) => void;
  onReplayHandled: () => void;
}

const FAULT_LABEL: Record<FaultKind, string> = {
  none: 'Không lỗi',
  stuck: 'Kẹt giá trị',
  lost: 'Mất tín hiệu',
};

function formatTime(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function outputDisplay(project: Project, state: SimState, device: Device): string {
  const value = state.outputs[device.tag];
  if (device.signal === 'DO') {
    return value === true ? 'BẬT' : 'TẮT';
  }
  return `${String(value)} ${device.range?.unit ?? ''}`.trim();
}

export function SimulatorTab({
  project,
  replay,
  onSaveDevice,
  onDeleteDevice,
  onSaveRule,
  onDeleteRule,
  onReplayHandled,
}: Props) {
  const [sim, setSim] = useState<SimState>(() => initSim(project));
  const [running, setRunning] = useState(false);
  const [editingDevice, setEditingDevice] = useState<Device | 'new' | null>(null);
  const [editingRule, setEditingRule] = useState<Rule | 'new' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const [replayNote, setReplayNote] = useState<string | null>(null);
  const lastReplayKey = useRef<number | null>(null);

  const inputDevices = useMemo(
    () =>
      project.devices.filter(
        (d) => (d.signal === 'DI' || d.signal === 'AI') && d.type !== 'estop',
      ),
    [project.devices],
  );
  const estops = useMemo(
    () => project.devices.filter((d) => d.type === 'estop'),
    [project.devices],
  );
  const outputs = useMemo(
    () => project.devices.filter((d) => d.signal === 'DO' || d.signal === 'AO'),
    [project.devices],
  );
  const signals = useMemo(() => allocateSignals(project.devices), [project.devices]);
  const stCode = useMemo(() => generateST(project), [project]);
  const csv = useMemo(() => signalCsv(project), [project]);
  const diagrams = useMemo(() => outputDiagrams(project), [project]);
  const aoActions = useMemo(() => analogActions(project), [project]);

  useEffect(() => {
    setSim(initSim(project));
    setRunning(false);
  }, [project.devices, project.rules]);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      setSim((previous) => simScan(project, previous));
    }, 250);
    return () => window.clearInterval(timer);
  }, [running, project]);

  useEffect(() => {
    if (!replay) return;
    if (lastReplayKey.current === replay.key) return;
    lastReplayKey.current = replay.key;
    setRunning(false);
    setSim(replaySim(project, replay.trace));
    setReplayNote(replay.trace.note);
    onReplayHandled();
    // Chỉ áp dụng khi key đổi; project được đọc tại thời điểm phát lại.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replay?.key]);

  const toggleDigital = (device: Device) => {
    const current = sim.values[device.tag]?.on ?? false;
    setSim((previous) => setSimInput(project, previous, device.tag, { on: !current }));
  };

  const changeAnalog = (device: Device, value: number) => {
    setSim((previous) => setSimInput(project, previous, device.tag, { value }));
  };

  const changeFault = (device: Device, kind: FaultKind) => {
    setSim((previous) => setSimFault(project, previous, device.tag, kind));
  };

  const estopLabels = estops.map((device) => ({
    device,
    pressed: estopTripped(sim.values[device.tag], sim.faults[device.tag]),
  }));
  const anyEstopBlocked = estopLabels.some((item) => item.pressed);

  const handleDeleteDevice = (device: Device) => {
    const referencing = thatReferencedTag(project, device.tag);
    const message =
      referencing.length > 0
        ? `Xóa ${device.tag}? ${referencing.length} luật đang dùng thiết bị này cũng sẽ bị xóa.`
        : `Xóa thiết bị ${device.tag}?`;
    if (window.confirm(message)) {
      onDeleteDevice(device.id);
      setNotice(`Đã xóa ${device.tag} và ${referencing.length} luật liên quan.`);
    }
  };

  const handleDeleteRule = (rule: Rule) => {
    if (window.confirm(`Xóa luật "${rule.name}"?`)) {
      onDeleteRule(rule.id);
      setNotice(`Đã xóa luật "${rule.name}".`);
    }
  };

  const copyST = async () => {
    try {
      await navigator.clipboard.writeText(stCode);
      setCopyStatus('Đã sao chép code ST.');
    } catch {
      setCopyStatus('Không sao chép được. Hãy bôi đen code và sao chép thủ công.');
    }
  };

  return (
    <div className="tab-page">
      <div className="page-head">
        <div>
          <h1>Tab 2 · Máy ảo PLC</h1>
          <p className="muted">
            Thêm thiết bị và luật bằng form. Bộ mô phỏng và code{' '}
            <Term name="ST" /> sinh từ cùng một mô hình luật. Mỗi bước quét là{' '}
            {SCAN_MS} ms mô phỏng.
          </p>
        </div>
      </div>

      {notice && (
        <div className="banner banner-success">
          <span>{notice}</span>
          <button type="button" className="btn btn-tiny" onClick={() => setNotice(null)}>
            Đóng
          </button>
        </div>
      )}

      {replayNote && (
        <div className="banner banner-warn">
          <span>
            <strong>Đang phát lại lỗi:</strong> {replayNote} Bấm Chạy/Từng bước để xem
            diễn biến.
          </span>
          <button type="button" className="btn btn-tiny" onClick={() => setReplayNote(null)}>
            Đóng
          </button>
        </div>
      )}

      <section className="card">
        <div className="card-head row-between">
          <div>
            <h2>Điều khiển mô phỏng</h2>
            <p className="muted small">
              Quét lần {sim.scan} · thời gian mô phỏng {formatTime(sim.timeMs)} ·{' '}
              {sim.estopLatched ? 'DỪNG KHẨN ĐANG CHỐT' : 'bình thường'}
            </p>
          </div>
          <div className="control-row">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setRunning(true)}
              disabled={running}
            >
              ▶ Chạy
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setRunning(false)}
              disabled={!running}
            >
              ⏸ Tạm dừng
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setRunning(false);
                setSim((previous) => simScan(project, previous));
              }}
            >
              Bước tiếp
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                setRunning(false);
                setSim((previous) => resetEstop(project, previous));
              }}
              disabled={!sim.estopLatched || anyEstopBlocked}
              title={
                anyEstopBlocked
                  ? 'Phải nhả nút và xử lý lỗi tín hiệu dừng khẩn trước khi reset'
                  : 'Reset khi đã nhả nút dừng khẩn'
              }
            >
              Reset dừng khẩn
            </button>
          </div>
        </div>

        <div className="safety-panel">
          <div className="safety-head">
            <h3>An toàn / dừng khẩn</h3>
            <span className={sim.estopLatched ? 'chip chip-danger' : 'chip chip-ok'}>
              {sim.estopLatched ? 'Đã chốt dừng khẩn' : 'Không chốt'}
            </span>
          </div>
          {estops.length === 0 ? (
            <p className="inline-error">
              Chưa có thiết bị dừng khẩn. Hãy thêm thiết bị loại “Dừng khẩn” (DI) để mô
              phỏng an toàn.
            </p>
          ) : (
            <div className="estop-list">
              {estops.map((device) => {
                const pressed = estopTripped(
                  sim.values[device.tag],
                  sim.faults[device.tag],
                );
                const fault = sim.faults[device.tag]?.kind ?? 'none';
                return (
                  <div className="estop-item" key={device.id}>
                    <div>
                      <strong>{device.tag}</strong> – {device.name}
                      <div className="muted small">
                        Trạng thái nút: {pressed ? 'ĐANG NHẤN' : 'đã nhả'}
                        {fault !== 'none' ? ` · lỗi: ${FAULT_LABEL[fault]}` : ''}
                      </div>
                    </div>
                    <div className="control-row">
                      <button
                        type="button"
                        className={pressed ? 'btn btn-danger' : 'btn'}
                        onClick={() => toggleDigital(device)}
                        disabled={fault !== 'none'}
                      >
                        {pressed ? 'Nhả nút' : 'Nhấn dừng khẩn'}
                      </button>
                      <select
                        value={fault}
                        onChange={(e) => changeFault(device, e.target.value as FaultKind)}
                      >
                        {(Object.keys(FAULT_LABEL) as FaultKind[]).map((kind) => (
                          <option key={kind} value={kind}>
                            {FAULT_LABEL[kind]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <p className="muted small">
            Dừng khẩn dùng tiếp điểm thường đóng (NC): mất tín hiệu hoặc kẹt giá trị
            cũng bị coi là nguy hiểm và chốt dừng khẩn. Nhả nút không tự chạy lại; phải
            xử lý lỗi rồi bấm Reset khi hệ thống an toàn. Trong đời thật, mạch dừng khẩn
            phải dùng phần cứng an toàn.
          </p>
        </div>

        <div className="grid grid-2 sim-panels">
          <div className="panel">
            <h3>Đầu vào (bật/tắt, kéo giá trị, giả lập lỗi)</h3>
            {inputDevices.length === 0 && (
              <p className="muted">Chưa có cảm biến hoặc nút nhấn.</p>
            )}
            {inputDevices.map((device) => {
              const value = sim.values[device.tag];
              const fault = sim.faults[device.tag]?.kind ?? 'none';
              return (
                <div className="io-row" key={device.id}>
                  <div className="io-main">
                    <span className="io-tag">{device.tag}</span>
                    <span className="io-name">{device.name}</span>
                    {fault !== 'none' && (
                      <span className="chip chip-warn">{FAULT_LABEL[fault]}</span>
                    )}
                  </div>
                  <div className="io-controls">
                    {device.signal === 'DI' ? (
                      <button
                        type="button"
                        className={value?.on ? 'btn btn-on' : 'btn'}
                        onClick={() => toggleDigital(device)}
                        disabled={fault !== 'none'}
                      >
                        {value?.on ? 'BẬT' : 'TẮT'}
                      </button>
                    ) : (
                      <div className="analog">
                        <input
                          type="range"
                          min={device.range?.min ?? 0}
                          max={device.range?.max ?? 100}
                          step={(device.range?.max ?? 100) - (device.range?.min ?? 0) > 20 ? 1 : 0.1}
                          value={value?.value ?? 0}
                          onChange={(e) => changeAnalog(device, Number(e.target.value))}
                          disabled={fault !== 'none'}
                        />
                        <span className="analog-value">
                          {value?.value ?? 0} {device.range?.unit ?? ''}
                        </span>
                      </div>
                    )}
                    <select
                      value={fault}
                      onChange={(e) => changeFault(device, e.target.value as FaultKind)}
                      aria-label={`Lỗi giả lập cho ${device.tag}`}
                    >
                      {(Object.keys(FAULT_LABEL) as FaultKind[]).map((kind) => (
                        <option key={kind} value={kind}>
                          {FAULT_LABEL[kind]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="panel">
            <h3>Đầu ra</h3>
            {outputs.length === 0 && <p className="muted">Chưa có đầu ra.</p>}
            {outputs.map((device) => {
              const value = sim.outputs[device.tag];
              const on =
                device.signal === 'DO'
                  ? value === true
                  : typeof value === 'number' && value > 0;
              return (
                <div className="io-row" key={device.id}>
                  <div className="io-main">
                    <span className={`led ${on ? 'led-on' : 'led-off'}`} aria-hidden="true" />
                    <span className="io-tag">{device.tag}</span>
                    <span className="io-name">{device.name}</span>
                  </div>
                  <div className="io-controls">
                    <strong>{outputDisplay(project, sim, device)}</strong>
                    <span className="muted small">
                      an toàn:{' '}
                      {device.signal === 'DO'
                        ? `${safeDOValue(device) ? 'BẬT' : 'TẮT'}${
                            device.safeState === undefined ? ' (mặc định)' : ''
                          }`
                        : device.signal === 'AO'
                          ? `${safeAOValue(device)}${
                              device.safeValue === undefined ? ' (mặc định)' : ''
                            }`
                          : device.type === 'estop'
                            ? 'NC (TRUE = bình thường)'
                            : '—'}
                    </span>
                  </div>
                </div>
              );
            })}
            {aoActions.length > 0 && (
              <p className="muted small">
                Đầu ra tương tự (AO) hiển thị giá trị đặt. Dừng khẩn dùng giá trị an toàn
                đã khai báo hoặc mặc định nhỏ nhất của thang đo.
              </p>
            )}
          </div>
        </div>

        <div className="log-panel">
          <div className="row-between">
            <h3>Nhật ký sự kiện</h3>
            <span className="muted small">{sim.log.length} mục (giữ 200 mục gần nhất)</span>
          </div>
          <div className="log" role="log" aria-live="polite">
            {[...sim.log]
              .slice(-80)
              .reverse()
              .map((entry, index) => (
                <div className={`log-row log-${entry.level}`} key={`${entry.timeMs}-${index}`}>
                  <span className="log-time">
                    {formatTime(entry.timeMs)} · quét {entry.scan}
                  </span>
                  <span>{entry.message}</span>
                </div>
              ))}
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-head row-between">
          <div>
            <h2>Thiết bị</h2>
            <p className="muted small">{project.devices.length} thiết bị</p>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setEditingDevice('new')}
          >
            + Thêm thiết bị
          </button>
        </div>

        {editingDevice && (
          <DeviceForm
            key={editingDevice === 'new' ? 'new' : editingDevice.id}
            initial={editingDevice === 'new' ? null : editingDevice}
            devices={project.devices}
            onSave={(device) => {
              onSaveDevice(device);
              setEditingDevice(null);
              setNotice(`Đã lưu thiết bị ${device.tag}.`);
            }}
            onCancel={() => setEditingDevice(null)}
          />
        )}

        {project.devices.length === 0 ? (
          <p className="muted">Chưa có thiết bị. Bấm “Thêm thiết bị” để bắt đầu.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Tag</th>
                  <th>Tên</th>
                  <th>Loại</th>
                  <th>Tín hiệu</th>
                  <th>An toàn</th>
                  <th>Hậu quả khi hỏng</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {project.devices.map((device) => (
                  <tr key={device.id}>
                    <td>
                      <code>{device.tag}</code>
                    </td>
                    <td>{device.name}</td>
                    <td>{device.type}</td>
                    <td>{device.signal}</td>
                    <td>
                      {device.signal === 'DO'
                        ? `${safeDOValue(device) ? 'BẬT' : 'TẮT'}${
                            device.safeState === undefined ? ' (mặc định)' : ''
                          }`
                        : device.signal === 'AO'
                          ? `${safeAOValue(device)}${
                              device.safeValue === undefined ? ' (mặc định)' : ''
                            }`
                          : device.type === 'estop'
                            ? 'NC'
                            : '—'}
                    </td>
                    <td className="cell-wrap">{device.failConsequence}</td>
                    <td className="cell-actions">
                      <button
                        type="button"
                        className="btn btn-tiny"
                        onClick={() => setEditingDevice(device)}
                      >
                        Sửa
                      </button>
                      <button
                        type="button"
                        className="btn btn-tiny btn-danger"
                        onClick={() => handleDeleteDevice(device)}
                      >
                        Xóa
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-head row-between">
          <div>
            <h2>Luật điều khiển</h2>
            <p className="muted small">
              Mỗi luật được đọc thành một câu tiếng Việt. Ưu tiên lớn hơn thắng khi cùng
              tác động một đầu ra.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setEditingRule('new')}
            disabled={outputs.length === 0}
            title={outputs.length === 0 ? 'Cần có ít nhất một đầu ra DO/AO' : ''}
          >
            + Thêm luật
          </button>
        </div>

        {editingRule && (
          <RuleForm
            key={editingRule === 'new' ? 'new' : editingRule.id}
            initial={editingRule === 'new' ? null : editingRule}
            devices={project.devices}
            onSave={(rule) => {
              onSaveRule(rule);
              setEditingRule(null);
              setNotice(`Đã lưu luật "${rule.name}".`);
            }}
            onCancel={() => setEditingRule(null)}
          />
        )}

        {project.rules.length === 0 ? (
          <p className="muted">Chưa có luật. Thêm đầu ra rồi tạo luật để mô phỏng.</p>
        ) : (
          <div className="rule-list">
            {project.rules.map((rule) => (
              <div className={rule.enabled ? 'rule-item' : 'rule-item rule-disabled'} key={rule.id}>
                <div className="rule-main">
                  <div className="rule-name">
                    {rule.name}{' '}
                    <span className={rule.enabled ? 'chip chip-ok' : 'chip'}>
                      {rule.enabled ? 'đang bật' : 'đang tắt'}
                    </span>
                  </div>
                  <div className="rule-sentence">{describeRule(rule, project.devices)}</div>
                  <div className="muted small">
                    Hành động: {rule.action.tag} · ưu tiên {rule.priority} · trễ{' '}
                    {rule.delayMs} ms
                  </div>
                </div>
                <div className="rule-actions">
                  <button
                    type="button"
                    className="btn btn-tiny"
                    onClick={() => onSaveRule({ ...rule, enabled: !rule.enabled })}
                  >
                    {rule.enabled ? 'Tắt' : 'Bật'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-tiny"
                    onClick={() => setEditingRule(rule)}
                  >
                    Sửa
                  </button>
                  <button
                    type="button"
                    className="btn btn-tiny btn-danger"
                    onClick={() => handleDeleteRule(rule)}
                  >
                    Xóa
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Bảng tín hiệu</h2>
          <p className="muted small">
            Địa chỉ được cấp tự động theo thứ tự, mỗi tín hiệu một địa chỉ riêng. Không
            cần nhập tay nên không thể trùng.
          </p>
        </div>
        <SignalTable rows={signals} />
      </section>

      <section className="card">
        <div className="card-head row-between">
          <div>
            <h2>Code Structured Text (IEC 61131-3)</h2>
            <p className="muted small">
              Sinh từ đúng mô hình luật của bộ mô phỏng. <Term name="ST" /> cần được kỹ sư
              kiểm tra trước khi dùng thật.
            </p>
          </div>
          <div className="control-row">
            <button type="button" className="btn" onClick={copyST}>
              Sao chép ST
            </button>
            <button
              type="button"
              className="btn"
              onClick={() =>
                downloadText(
                  `${slugifyFilename(project.name)}.st`,
                  stCode,
                  'text/plain;charset=utf-8',
                )
              }
            >
              Tải .st
            </button>
            <button
              type="button"
              className="btn"
              onClick={() =>
                downloadText(
                  `${slugifyFilename(project.name)}-tin-hieu.csv`,
                  csv,
                  'text/csv;charset=utf-8',
                )
              }
            >
              Tải CSV tín hiệu
            </button>
          </div>
        </div>
        {copyStatus && <p className="muted small">{copyStatus}</p>}
        <div className="banner banner-warn">{DISCLAIMER}</div>
        <pre className="code">{stCode}</pre>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Sơ đồ trạng thái</h2>
          <p className="muted small">
            Sinh từ các luật đang bật. Đầu ra giữ trạng thái cũ nếu không có lệnh mới.
          </p>
        </div>
        <StateDiagram project={project} />
        {diagrams.length > 0 && (
          <p className="muted small">
            Có {diagrams.length} đầu ra số được vẽ. Đầu ra tương tự (AO) xem giá trị đặt
            trong bảng tín hiệu và phần mô phỏng.
          </p>
        )}
      </section>

      <Disclaimer />
    </div>
  );
}
