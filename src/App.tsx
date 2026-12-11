import { useEffect, useRef, useState } from 'react';
import type { Environment, Project, ReplayTrace } from './types';
import { DISCLAIMER } from './types';
import {
  cloneProject,
  createEmptyProject,
  describeErrors,
  loadStoredProject,
  parseProjectJson,
  removeStoredProject,
  saveStoredProject,
  serializeProject,
  STORAGE_KEY,
} from './lib/project';
import { renameTagInProject, ruleReferencesTag } from './lib/edit';
import { downloadText, slugifyFilename } from './lib/download';
import { HomeTab } from './components/HomeTab';
import { SelectorTab } from './components/SelectorTab';
import { SimulatorTab } from './components/SimulatorTab';
import { LintTab } from './components/LintTab';
import { AlarmTab } from './components/AlarmTab';
import { Term } from './components/Term';

type TabId = 'home' | 'selector' | 'sim' | 'lint' | 'alarms';

interface Banner {
  kind: 'info' | 'success' | 'warn' | 'danger';
  text: string;
}

const TABS: Array<{ id: TabId; label: string; short: string }> = [
  { id: 'home', label: 'Trang đầu', short: 'Nhà' },
  { id: 'selector', label: '1 · Chọn thiết bị', short: '1 · Thiết bị' },
  { id: 'sim', label: '2 · Máy ảo', short: '2 · Máy ảo' },
  { id: 'lint', label: '3 · Kiểm lỗi', short: '3 · Lỗi' },
  { id: 'alarms', label: '4 · Cảnh báo', short: '4 · Cảnh báo' },
];

export default function App() {
  const [loadResult] = useState(() => loadStoredProject());
  const [project, setProject] = useState<Project>(
    () => loadResult.project ?? createEmptyProject(),
  );
  const [autosave, setAutosave] = useState(!loadResult.error);
  const [saveStatus, setSaveStatus] = useState<string>('');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>('home');
  const [banner, setBanner] = useState<Banner | null>(
    loadResult.error ? { kind: 'danger', text: loadResult.error } : null,
  );
  const [replay, setReplay] = useState<{ trace: ReplayTrace; key: number } | null>(
    null,
  );
  const fileInputRef = useRef<HTMLInputElement>(null);

  const updateProject = (updater: (current: Project) => Project) => {
    setAutosave(true);
    setProject((current) => {
      const next = updater(current);
      return { ...next, updatedAt: new Date().toISOString() };
    });
  };

  useEffect(() => {
    if (!autosave) return;
    const timer = window.setTimeout(() => {
      const result = saveStoredProject(project);
      if (result.ok) {
        setSaveStatus(
          `Đã tự lưu lúc ${new Date().toLocaleTimeString('vi-VN')} (localStorage)`,
        );
        setSaveError(null);
      } else {
        setSaveError(result.error ?? 'Không lưu được dữ liệu.');
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [project, autosave]);

  const applyLoadedProject = (next: Project, message: string) => {
    setAutosave(true);
    setProject({ ...cloneProject(next), updatedAt: new Date().toISOString() });
    setBanner({ kind: 'success', text: message });
    setTab('sim');
    setReplay(null);
  };

  const openSample = (sample: Project) => {
    if (
      (project.devices.length > 0 || project.rules.length > 0) &&
      !window.confirm(
        'Mở dự án mẫu sẽ thay dự án hiện tại (dự án hiện tại đã được tự lưu). Tiếp tục?',
      )
    ) {
      return;
    }
    applyLoadedProject(sample, `Đã mở dự án mẫu "${sample.name}".`);
  };

  const handleNew = () => {
    if (
      (project.devices.length > 0 || project.rules.length > 0) &&
      !window.confirm('Tạo dự án mới sẽ thay dự án hiện tại. Tiếp tục?')
    ) {
      return;
    }
    const fresh = createEmptyProject();
    setAutosave(true);
    setProject(fresh);
    setReplay(null);
    setTab('selector');
    setBanner({ kind: 'info', text: 'Đã tạo dự án mới. Hãy nhập môi trường và thiết bị.' });
  };

  const handleDeleteAll = () => {
    if (
      !window.confirm(
        'Xóa toàn bộ dự án khỏi trình duyệt? Hãy xuất file JSON trước nếu cần giữ dữ liệu.',
      )
    ) {
      return;
    }
    removeStoredProject();
    setAutosave(false);
    setProject(createEmptyProject());
    setReplay(null);
    setSaveStatus('');
    setSaveError(null);
    setTab('home');
    setBanner({
      kind: 'warn',
      text: 'Đã xóa dự án khỏi localStorage. Dự án mới sẽ được lưu khi bạn chỉnh sửa.',
    });
  };

  const handleExport = () => {
    downloadText(
      `${slugifyFilename(project.name)}.json`,
      serializeProject(project),
      'application/json;charset=utf-8',
    );
    setBanner({ kind: 'success', text: 'Đã xuất file JSON (có kèm lưu ý an toàn).' });
  };

  const handleImportClick = () => fileInputRef.current?.click();

  const handleImportFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseProjectJson(text);
      if (!parsed.ok) {
        setBanner({
          kind: 'danger',
          text:
            'File JSON không hợp lệ, dự án hiện tại được giữ nguyên.\n' +
            describeErrors(parsed.errors),
        });
        return;
      }
      applyLoadedProject(parsed.project, `Đã nhập dự án "${parsed.project.name}".`);
    } catch (error) {
      setBanner({
        kind: 'danger',
        text: `Không đọc được file: ${
          error instanceof Error ? error.message : String(error)
        }`,
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveDevice = (device: import('./types').Device) => {
    updateProject((current) => {
      const previous = current.devices.find((item) => item.id === device.id);
      let next: Project = {
        ...current,
        devices: previous
          ? current.devices.map((item) => (item.id === device.id ? device : item))
          : [...current.devices, device],
      };
      if (previous && previous.tag.toLowerCase() !== device.tag.toLowerCase()) {
        next = renameTagInProject(next, previous.tag, device.tag);
      }
      return next;
    });
  };

  const handleDeleteDevice = (id: string) => {
    updateProject((current) => {
      const device = current.devices.find((item) => item.id === id);
      if (!device) return current;
      return {
        ...current,
        devices: current.devices.filter((item) => item.id !== id),
        rules: current.rules.filter(
          (rule) => !ruleReferencesTag(rule, device.tag),
        ),
      };
    });
  };

  const handleSaveRule = (rule: import('./types').Rule) => {
    updateProject((current) => ({
      ...current,
      rules: current.rules.some((item) => item.id === rule.id)
        ? current.rules.map((item) => (item.id === rule.id ? rule : item))
        : [...current.rules, rule],
    }));
  };

  const handleDeleteRule = (id: string) => {
    updateProject((current) => ({
      ...current,
      rules: current.rules.filter((rule) => rule.id !== id),
    }));
  };

  const handleEnvironmentChange = (environment: Environment) => {
    updateProject((current) => ({ ...current, environment }));
  };

  const handleReplay = (trace: ReplayTrace) => {
    setReplay({ trace, key: Date.now() });
    setTab('sim');
    setBanner({
      kind: 'info',
      text: 'Đang phát lại một trạng thái lỗi trên tab 2. Nhật ký mô phỏng ghi rõ thứ tự thao tác.',
    });
  };

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            4
          </div>
          <div>
            <strong>Tự động hóa 4 tab</strong>
            <span>Bản nháp để học và demo · không gọi AI · dữ liệu lưu trong trình duyệt</span>
          </div>
        </div>
        <div className="project-tools">
          <label className="project-name">
            <span>Dự án</span>
            <input
              value={project.name}
              onChange={(e) =>
                updateProject((current) => ({ ...current, name: e.target.value }))
              }
              aria-label="Tên dự án"
            />
          </label>
          <div className="save-line">
            {saveError ? (
              <span className="text-danger">{saveError}</span>
            ) : (
              <span className="muted small">
                {autosave ? saveStatus || 'Tự lưu vào localStorage' : 'Chưa bật tự lưu'}
              </span>
            )}
          </div>
          <div className="tool-buttons">
            <button type="button" className="btn btn-tiny" onClick={handleExport}>
              Xuất JSON
            </button>
            <button type="button" className="btn btn-tiny" onClick={handleImportClick}>
              Nhập JSON
            </button>
            <button type="button" className="btn btn-tiny" onClick={handleNew}>
              Tạo mới
            </button>
            <button type="button" className="btn btn-tiny btn-danger" onClick={handleDeleteAll}>
              Xóa
            </button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="visually-hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleImportFile(file);
            }}
          />
        </div>
      </header>

      <nav className="tabs" aria-label="Các tab">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={tab === item.id ? 'tab-button active' : 'tab-button'}
            onClick={() => setTab(item.id)}
            aria-current={tab === item.id ? 'page' : undefined}
          >
            <span className="tab-full">{item.label}</span>
            <span className="tab-short">{item.short}</span>
          </button>
        ))}
      </nav>

      {banner && (
        <div className={`banner banner-${banner.kind} app-banner`} role="status">
          <span className="banner-text">{banner.text}</span>
          <button
            type="button"
            className="btn btn-tiny"
            onClick={() => setBanner(null)}
          >
            Đóng
          </button>
        </div>
      )}

      {saveError && (
        <div className="banner banner-danger app-banner" role="alert">
          <span>
            {saveError} Hãy xuất file JSON để giữ dữ liệu. (Khóa lưu: {STORAGE_KEY})
          </span>
        </div>
      )}

      <main>
        {tab === 'home' && (
          <HomeTab
            project={project}
            onOpenSample={openSample}
            onGoTo={(next) => setTab(next)}
          />
        )}
        {tab === 'selector' && (
          <SelectorTab
            environment={project.environment}
            onChangeEnvironment={handleEnvironmentChange}
          />
        )}
        {tab === 'sim' && (
          <SimulatorTab
            project={project}
            replay={replay}
            onSaveDevice={handleSaveDevice}
            onDeleteDevice={handleDeleteDevice}
            onSaveRule={handleSaveRule}
            onDeleteRule={handleDeleteRule}
            onReplayHandled={() => setReplay(null)}
          />
        )}
        {tab === 'lint' && (
          <LintTab
            project={project}
            onReplay={handleReplay}
            onGoToSim={() => setTab('sim')}
          />
        )}
        {tab === 'alarms' && (
          <AlarmTab
            project={project}
            onUpdateDevice={handleSaveDevice}
            onGoToSim={() => setTab('sim')}
          />
        )}
      </main>

      <footer className="app-footer">
        <p>
          <strong>{DISCLAIMER}</strong>
        </p>
        <p className="muted small">
          Không có backend, không gọi API AI. Dữ liệu nằm trong localStorage của trình
          duyệt. Xem thêm <Term name="PLC" />, <Term name="IP" />, <Term name="ST" />,{' '}
          <Term name="deadband" /> trong phần chú thích.
        </p>
      </footer>
    </div>
  );
}
