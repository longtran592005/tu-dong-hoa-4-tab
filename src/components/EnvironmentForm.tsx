import type { Environment, DustLevel, LocationKind, WaterExposure } from '../types';
import { Term } from './Term';

interface Props {
  environment: Environment;
  onChange: (environment: Environment) => void;
}

const DUST_LABEL: Record<DustLevel, string> = {
  low: 'Thấp',
  medium: 'Trung bình',
  high: 'Cao',
};

const WATER_LABEL: Record<WaterExposure, string> = {
  none: 'Không có nước',
  splash: 'Bắn nước',
  spray: 'Xịt nước',
  submersion: 'Ngâm nước',
};

export function EnvironmentForm({ environment, onChange }: Props) {
  const patch = (part: Partial<Environment>) => onChange({ ...environment, ...part });
  const errors: string[] = [];
  if (environment.tempMin > environment.tempMax) {
    errors.push('Nhiệt độ tối thiểu đang lớn hơn nhiệt độ tối đa.');
  }
  if (environment.humidity < 0 || environment.humidity > 100) {
    errors.push('Độ ẩm phải nằm trong khoảng 0–100%.');
  }

  return (
    <section className="card">
      <div className="card-head">
        <h2>Môi trường lắp đặt</h2>
        <p className="muted">
          Thông tin này dùng chung cho cả 4 tab. Sửa ở đây sẽ áp dụng cho dự án.
        </p>
      </div>
      <div className="grid grid-3">
        <label className="field">
          <span>Vị trí</span>
          <select
            value={environment.location}
            onChange={(e) => patch({ location: e.target.value as LocationKind })}
          >
            <option value="indoor">Trong nhà</option>
            <option value="outdoor">Ngoài trời</option>
          </select>
        </label>
        <label className="field">
          <span>Nhiệt độ thấp nhất (°C)</span>
          <input
            type="number"
            value={environment.tempMin}
            onChange={(e) => patch({ tempMin: Number(e.target.value) })}
          />
        </label>
        <label className="field">
          <span>Nhiệt độ cao nhất (°C)</span>
          <input
            type="number"
            value={environment.tempMax}
            onChange={(e) => patch({ tempMax: Number(e.target.value) })}
          />
        </label>
        <label className="field">
          <span>Độ ẩm (%)</span>
          <input
            type="number"
            min={0}
            max={100}
            value={environment.humidity}
            onChange={(e) => patch({ humidity: Number(e.target.value) })}
          />
        </label>
        <label className="field">
          <span>Mức bụi</span>
          <select
            value={environment.dust}
            onChange={(e) => patch({ dust: e.target.value as DustLevel })}
          >
            {(Object.keys(DUST_LABEL) as DustLevel[]).map((key) => (
              <option key={key} value={key}>
                {DUST_LABEL[key]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Nước</span>
          <select
            value={environment.water}
            onChange={(e) => patch({ water: e.target.value as WaterExposure })}
          >
            {(Object.keys(WATER_LABEL) as WaterExposure[]).map((key) => (
              <option key={key} value={key}>
                {WATER_LABEL[key]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="checks">
        <label className="check">
          <input
            type="checkbox"
            checked={environment.corrosive}
            onChange={(e) => patch({ corrosive: e.target.checked })}
          />
          <span>Có hóa chất ăn mòn</span>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={environment.vibration}
            onChange={(e) => patch({ vibration: e.target.checked })}
          />
          <span>Có rung động</span>
        </label>
        <label className="check check-danger">
          <input
            type="checkbox"
            checked={environment.explosionRisk}
            onChange={(e) => patch({ explosionRisk: e.target.checked })}
          />
          <span>Có nguy cơ cháy nổ (yêu cầu chứng nhận phòng nổ)</span>
        </label>
      </div>
      <p className="muted small">
        Cấp bảo vệ <Term name="IP" /> tối thiểu được tính từ bụi, nước và vị trí. Đây là
        mức tham khảo, không thay thế đánh giá của kỹ sư.
      </p>
      {errors.length > 0 && (
        <div className="inline-error" role="alert">
          {errors.map((error) => (
            <div key={error}>{error}</div>
          ))}
        </div>
      )}
    </section>
  );
}
