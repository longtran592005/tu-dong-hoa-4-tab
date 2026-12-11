import { useEffect, useState } from 'react';
import type { Project, ReplayTrace } from '../types';
import type { FindingKind, LintFinding, LintResult } from '../lib/lint';
import { runLintInWorker } from '../lib/lintClient';
import { Disclaimer } from './Disclaimer';
import { Term } from './Term';

interface Props {
  project: Project;
  onReplay: (trace: ReplayTrace) => void;
  onGoToSim: () => void;
}

const SEVERITY_LABEL: Record<LintFinding['severity'], string> = {
  high: 'Nghiêm trọng',
  medium: 'Trung bình',
  low: 'Thấp',
  info: 'Thông tin',
};

const KIND_LABEL: Record<FindingKind, string> = {
  conflict: 'Lệnh ngược nhau',
  unreachable: 'Luật không xảy ra',
  redundant: 'Luật thừa',
  duplicate: 'Luật trùng',
  'output-no-off': 'Không tắt được',
  'output-uncontrolled': 'Đầu ra không điều khiển',
  stuck: 'Trạng thái kẹt',
  oscillation: 'Dao động',
  'estop-missing': 'Thiếu dừng khẩn',
  'estop-unsafe': 'Dừng khẩn không an toàn',
  'sensor-conflict': 'Cảm biến mâu thuẫn',
  'state-limit': 'Chưa duyệt hết',
};

function formatNumber(value: number): string {
  return Math.round(value).toLocaleString('vi-VN');
}

export function LintTab({ project, onReplay, onGoToSim }: Props) {
  const [result, setResult] = useState<LintResult | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const outputCount = project.devices.filter(
    (device) => device.signal === 'DO' || device.signal === 'AO',
  ).length;
  const hasData = outputCount > 0 && project.rules.length > 0;

  useEffect(() => {
    setResult(null);
    setError(null);
  }, [project.devices, project.rules]);

  const run = async () => {
    setRunning(true);
    setError(null);
    try {
      const next = await runLintInWorker(project);
      setResult(next);
    } catch (runError) {
      setError(
        runError instanceof Error
          ? runError.message
          : 'Không chạy được kiểm lỗi. Hãy thử tải lại trang.',
      );
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="tab-page">
      <div className="page-head">
        <div>
          <h1>Tab 3 · Kiểm lỗi logic</h1>
          <p className="muted">
            Duyệt <Term name="stateSpace" /> có giới hạn trong{' '}
            <strong>Web Worker</strong> để tìm lệnh ngược nhau, luật thừa, đầu ra không
            tắt được, dừng khẩn không an toàn, cảm biến mâu thuẫn và dao động. Giá trị{' '}
            <Term name="AI" /> được chia theo các ngưỡng có trong luật.
          </p>
        </div>
      </div>

      {!hasData ? (
        <section className="card empty-state">
          <h2>Chưa có dữ liệu để kiểm lỗi</h2>
          <p>
            Tab 3 đọc thiết bị và luật từ tab 2. Hãy thêm ít nhất một đầu ra (DO/AO) và
            một luật điều khiển trước.
          </p>
          <p className="muted small">
            {project.devices.length === 0
              ? 'Dự án hiện chưa có thiết bị nào.'
              : outputCount === 0
                ? 'Dự án chưa có đầu ra DO/AO.'
                : 'Dự án chưa có luật nào.'}
          </p>
          <button type="button" className="btn btn-primary" onClick={onGoToSim}>
            Sang tab 2 · Máy ảo
          </button>
        </section>
      ) : (
        <>
          <section className="card">
            <div className="card-head row-between">
              <div>
                <h2>Chạy kiểm tra</h2>
                <p className="muted small">
                  Giới hạn: 8.000 tổ hợp trạng thái, 8 giá trị mỗi cảm biến tương tự, 12
                  vòng lặp ổn định. Quá giới hạn sẽ báo rõ “chưa duyệt hết”.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={run}
                disabled={running}
              >
                {running ? 'Đang duyệt trạng thái…' : 'Chạy kiểm lỗi'}
              </button>
            </div>

            {error && <div className="banner banner-danger">{error}</div>}

            {running && (
              <div className="banner banner-info">
                Đang chạy trong Web Worker. Giao diện vẫn dùng được; kết quả sẽ hiện khi
                xong.
              </div>
            )}

            {result && (
              <>
                <div className="stats">
                  <div className="stat">
                    <span className="stat-value">{formatNumber(result.stats.stateSpaceSize)}</span>
                    <span className="stat-label">tổ hợp lý thuyết</span>
                  </div>
                  <div className="stat">
                    <span className="stat-value">{formatNumber(result.stats.statesVisited)}</span>
                    <span className="stat-label">tổ hợp đã duyệt</span>
                  </div>
                  <div className="stat">
                    <span className="stat-value">{formatNumber(result.stats.stableStates)}</span>
                    <span className="stat-label">trạng thái ổn định</span>
                  </div>
                  <div className="stat">
                    <span className="stat-value">{result.findings.length}</span>
                    <span className="stat-label">phát hiện</span>
                  </div>
                </div>
                {result.stats.truncated && (
                  <div className="banner banner-warn">
                    <strong>Chưa duyệt hết không gian trạng thái.</strong> Kết quả chỉ áp
                    dụng cho phần đã duyệt. Xem mục “Chưa duyệt hết” bên dưới.
                  </div>
                )}
                <p className="muted small">{result.note}</p>
              </>
            )}
          </section>

          {result && (
            <section className="card">
              <div className="card-head">
                <h2>Kết quả ({result.findings.length})</h2>
                <p className="muted small">
                  Mỗi lỗi có mức độ, giải thích, cách sửa gợi ý. Khi có mẫu trạng thái, bấm
                  “Phát lại trên mô phỏng” để xem trên tab 2.
                </p>
              </div>
              {result.findings.length === 0 ? (
                <p className="banner banner-success">
                  Không phát hiện lỗi trong phần trạng thái đã duyệt. Đây không phải kết
                  luận an toàn tuyệt đối; vẫn cần kỹ sư kiểm tra.
                </p>
              ) : (
                <div className="finding-list">
                  {result.findings.map((finding) => (
                    <article className={`finding finding-${finding.severity}`} key={finding.id}>
                      <div className="finding-head">
                        <span className={`chip chip-${finding.severity}`}>
                          {SEVERITY_LABEL[finding.severity]}
                        </span>
                        <span className="chip">{KIND_LABEL[finding.kind]}</span>
                        <h3>{finding.title}</h3>
                      </div>
                      <p>{finding.explanation}</p>
                      <p>
                        <strong>Cách sửa gợi ý:</strong> {finding.fix}
                      </p>
                      {(finding.ruleIds?.length || finding.tags?.length) && (
                        <div className="finding-meta">
                          {finding.ruleIds && finding.ruleIds.length > 0 && (
                            <span>Luật: {finding.ruleIds.join(', ')}</span>
                          )}
                          {finding.tags && finding.tags.length > 0 && (
                            <span>Thiết bị: {finding.tags.join(', ')}</span>
                          )}
                        </div>
                      )}
                      {finding.trace && (
                        <div className="finding-replay">
                          <span className="muted small">{finding.trace.note}</span>
                          <button
                            type="button"
                            className="btn btn-tiny"
                            onClick={() => onReplay(finding.trace as ReplayTrace)}
                          >
                            Phát lại trên mô phỏng
                          </button>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}

      <Disclaimer />
    </div>
  );
}
