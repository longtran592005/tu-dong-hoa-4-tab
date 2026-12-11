import type { Environment, Measurement } from '../types';

export interface SourceRef {
  label: string;
  note: string;
  verified: boolean;
}

function unverified(label: string): SourceRef {
  return {
    label,
    note: 'Chưa kiểm chứng nội dung chi tiết trong bản nháp này.',
    verified: false,
  };
}

export const SOURCE_IP = unverified('IEC 60529 – mã cấp bảo vệ IP (chỉ tham chiếu tên tiêu chuẩn)');
export const SOURCE_MATERIAL = unverified(
  'Nguyên tắc chọn vật liệu vỏ theo môi trường (tài liệu kỹ thuật chung)',
);
export const SOURCE_GAS = unverified(
  'Nguyên tắc đo khí dễ cháy/độc (tài liệu kỹ thuật chung, chưa kiểm chứng)',
);

export interface SelectorOption {
  id: string;
  measurement: Measurement;
  label: string;
  principle: string;
  signalType: string;
  baseScore: number;
  strengths: string[];
  cautions: string[];
  adjust: (env: Environment) => { delta: number; notes: string[] };
  source: SourceRef;
}

function corrosionPenalty(env: Environment, amount: number): { delta: number; notes: string[] } {
  if (!env.corrosive) return { delta: 0, notes: [] };
  return {
    delta: -amount,
    notes: ['Môi trường có hóa chất ăn mòn: cần kiểm tra vật liệu tiếp xúc và vỏ.'],
  };
}

function dustPenalty(env: Environment, amount: number): { delta: number; notes: string[] } {
  if (env.dust !== 'high') return { delta: 0, notes: [] };
  return {
    delta: -amount,
    notes: ['Bụi cao: bụi bám có thể làm sai hoặc che tín hiệu.'],
  };
}

function waterPenalty(env: Environment, amount: number): { delta: number; notes: string[] } {
  if (env.water === 'submersion') {
    return {
      delta: -amount,
      notes: ['Có nguy cơ ngâm nước: cần vỏ và đầu dò chịu ngâm, kiểm tra sâu/thời gian.'],
    };
  }
  if (env.water === 'spray') {
    return {
      delta: -Math.round(amount / 2),
      notes: ['Có xịt nước: cần che chắn và cấp bảo vệ phù hợp.'],
    };
  }
  if (env.water === 'splash') {
    return {
      delta: -Math.round(amount / 4),
      notes: ['Có bắn nước: cần lắp đặt tránh nước đọng trực tiếp.'],
    };
  }
  return { delta: 0, notes: [] };
}

function humidityPenalty(env: Environment, amount: number): { delta: number; notes: string[] } {
  if (env.humidity <= 85) return { delta: 0, notes: [] };
  return {
    delta: -amount,
    notes: [`Độ ẩm cao (${env.humidity}%): có thể đọng sương, ảnh hưởng tín hiệu.`],
  };
}

function outdoorPenalty(env: Environment, amount: number): { delta: number; notes: string[] } {
  if (env.location !== 'outdoor') return { delta: 0, notes: [] };
  return {
    delta: -amount,
    notes: ['Ngoài trời: cần chịu nắng, mưa và thay đổi nhiệt độ.'],
  };
}

function vibrationPenalty(env: Environment, amount: number): { delta: number; notes: string[] } {
  if (!env.vibration) return { delta: 0, notes: [] };
  return {
    delta: -amount,
    notes: ['Có rung: cần gắn chắc và chọn nguyên lý ít bị rung ảnh hưởng.'],
  };
}

function combine(
  ...parts: Array<{ delta: number; notes: string[] }>
): { delta: number; notes: string[] } {
  return {
    delta: parts.reduce((sum, p) => sum + p.delta, 0),
    notes: parts.flatMap((p) => p.notes),
  };
}

export const SELECTOR_OPTIONS: SelectorOption[] = [
  // ===== MỨC =====
  {
    id: 'level-float',
    measurement: 'level',
    label: 'Công tắc phao (phao nổi)',
    principle: 'Phao nổi đóng/ngắt tiếp điểm khi mực nước tới một mức cố định.',
    signalType: 'DI (bật/tắt)',
    baseScore: 82,
    strengths: [
      'Đơn giản, dễ hiểu, phù hợp người mới.',
      'Chỉ báo một mức nên dễ kiểm tra bằng mắt.',
      'Tín hiệu DI dễ nối vào PLC.',
    ],
    cautions: [
      'Không đo mức liên tục.',
      'Cặn bẩn hoặc vật nổi có thể làm phao kẹt.',
    ],
    adjust: (env) =>
      combine(
        corrosionPenalty(env, 30),
        waterPenalty(env, 12),
        vibrationPenalty(env, 8),
      ),
    source: unverified('Nguyên tắc công tắc phao trong bồn chứa (tài liệu kỹ thuật chung)'),
  },
  {
    id: 'level-ultrasonic',
    measurement: 'level',
    label: 'Cảm biến siêu âm không tiếp xúc',
    principle: 'Phát sóng siêu âm xuống mặt nước và đo thời gian sóng phản hồi.',
    signalType: 'AI (4–20 mA hoặc tín hiệu số)',
    baseScore: 88,
    strengths: [
      'Đo mức liên tục, không chạm nước.',
      'Lắp phía trên bồn nên ít tiếp xúc hóa chất.',
      'Phù hợp theo dõi xu hướng mức.',
    ],
    cautions: [
      'Bọt, hơi nước, vật cản có thể gây sai số.',
      'Cần khoảng chết phía trên mặt nước.',
    ],
    adjust: (env) =>
      combine(
        dustPenalty(env, 20),
        humidityPenalty(env, 8),
        outdoorPenalty(env, 5),
        corrosionPenalty(env, 10),
      ),
    source: unverified('Nguyên tắc đo mức bằng siêu âm (tài liệu kỹ thuật chung)'),
  },
  {
    id: 'level-hydrostatic',
    measurement: 'level',
    label: 'Cảm biến áp suất thủy tĩnh',
    principle: 'Đo áp suất của cột nước để suy ra mức nước.',
    signalType: 'AI (4–20 mA)',
    baseScore: 80,
    strengths: [
      'Đo mức liên tục, ổn định khi bồn sâu.',
      'Ít bị ảnh hưởng bởi bọt trên mặt nước.',
      'Có thể đặt ở đáy bồn.',
    ],
    cautions: [
      'Phần tiếp xúc nước phải tương thích hóa chất.',
      'Cần thông khí cho ống dẫn áp.',
    ],
    adjust: (env) =>
      combine(
        corrosionPenalty(env, 25),
        waterPenalty(env, 8),
        vibrationPenalty(env, 5),
      ),
    source: unverified('Nguyên tắc đo mức bằng áp suất thủy tĩnh (tài liệu kỹ thuật chung)'),
  },
  {
    id: 'level-capacitive',
    measurement: 'level',
    label: 'Cảm biến điện dung nhúng',
    principle: 'Đo sự thay đổi điện dung khi chất lỏng dâng lên quanh đầu dò.',
    signalType: 'AI (4–20 mA)',
    baseScore: 70,
    strengths: ['Không có bộ phận cơ khí chuyển động.', 'Đo được mức liên tục.'],
    cautions: [
      'Cần hiệu chuẩn theo chất lỏng.',
      'Có thể bị ảnh hưởng khi chất lỏng bám thành bồn.',
    ],
    adjust: (env) =>
      combine(
        corrosionPenalty(env, 30),
        vibrationPenalty(env, 8),
        waterPenalty(env, 5),
      ),
    source: unverified('Nguyên tắc đo mức bằng điện dung (tài liệu kỹ thuật chung)'),
  },

  // ===== NHIỆT ĐỘ =====
  {
    id: 'temp-rtd',
    measurement: 'temperature',
    label: 'Cảm biến nhiệt điện trở (RTD, ví dụ PT100)',
    principle: 'Điện trở thay đổi theo nhiệt độ, mạch điện tử chuyển thành tín hiệu.',
    signalType: 'AI (RTD hoặc bộ chuyển đổi 4–20 mA)',
    baseScore: 90,
    strengths: [
      'Độ chính xác tốt trong dải nhiệt độ thông thường.',
      'Ổn định lâu dài.',
      'Dễ hiểu với người mới: nhiệt độ càng cao, điện trở càng lớn.',
    ],
    cautions: [
      'Cần đúng loại dây và bù điện trở dây.',
      'Cần bảo vệ đầu dò khỏi va đập và ẩm.',
    ],
    adjust: (env) =>
      combine(
        corrosionPenalty(env, 10),
        vibrationPenalty(env, 5),
        outdoorPenalty(env, 5),
      ),
    source: unverified('Nguyên tắc cảm biến RTD/PT100 (tài liệu kỹ thuật chung)'),
  },
  {
    id: 'temp-thermocouple',
    measurement: 'temperature',
    label: 'Cặp nhiệt điện (thermocouple)',
    principle: 'Hai kim loại khác nhau sinh điện áp nhỏ khi có chênh lệch nhiệt độ.',
    signalType: 'AI (mV, cần bộ chuyển đổi)',
    baseScore: 80,
    strengths: [
      'Dải nhiệt độ rộng.',
      'Đầu dò nhỏ, phản ứng nhanh.',
      'Phù hợp nhiệt độ cao nếu chọn đúng loại.',
    ],
    cautions: [
      'Tín hiệu nhỏ, dễ bị nhiễu.',
      'Cần bù nhiệt độ mối nối lạnh.',
    ],
    adjust: (env) =>
      combine(
        vibrationPenalty(env, 5),
        outdoorPenalty(env, 5),
        corrosionPenalty(env, 8),
      ),
    source: unverified('Nguyên tắc cặp nhiệt điện (tài liệu kỹ thuật chung)'),
  },
  {
    id: 'temp-ir',
    measurement: 'temperature',
    label: 'Đo nhiệt độ hồng ngoại không tiếp xúc',
    principle: 'Đo bức xạ hồng ngoại từ bề mặt vật thể.',
    signalType: 'AI (4–20 mA hoặc tín hiệu số)',
    baseScore: 72,
    strengths: [
      'Không tiếp xúc vật đang nóng.',
      'An toàn khi đo bề mặt chuyển động.',
      'Phù hợp đo nhanh nhiều điểm.',
    ],
    cautions: [
      'Chỉ đo nhiệt độ bề mặt, không đo bên trong.',
      'Bụi, hơi nước và hệ số phát xạ ảnh hưởng kết quả.',
    ],
    adjust: (env) =>
      combine(
        dustPenalty(env, 18),
        humidityPenalty(env, 10),
        corrosionPenalty(env, -5),
      ),
    source: unverified('Nguyên tắc đo nhiệt độ hồng ngoại (tài liệu kỹ thuật chung)'),
  },
  {
    id: 'temp-ntc',
    measurement: 'temperature',
    label: 'Điện trở nhiệt NTC',
    principle: 'Điện trở giảm khi nhiệt độ tăng, phù hợp dải nhiệt hẹp.',
    signalType: 'AI (điện trở, cần mạch chuyển đổi)',
    baseScore: 68,
    strengths: ['Rẻ và phổ biến trong thiết bị dân dụng.', 'Kích thước nhỏ.'],
    cautions: [
      'Dải nhiệt độ hẹp hơn RTD.',
      'Đường đặc tính phi tuyến, cần hiệu chuẩn.',
    ],
    adjust: (env) =>
      combine(
        outdoorPenalty(env, 10),
        corrosionPenalty(env, 10),
        humidityPenalty(env, 5),
      ),
    source: unverified('Nguyên tắc điện trở nhiệt NTC (tài liệu kỹ thuật chung)'),
  },

  // ===== ÁP SUẤT =====
  {
    id: 'pressure-transmitter',
    measurement: 'pressure',
    label: 'Bộ chuyển đổi áp suất (4–20 mA)',
    principle: 'Cảm biến biến dạng đo áp suất và chuyển thành dòng 4–20 mA.',
    signalType: 'AI (4–20 mA)',
    baseScore: 88,
    strengths: [
      'Tín hiệu chuẩn công nghiệp, dễ nối PLC.',
      'Đo liên tục, độ chính xác tốt.',
      'Có nhiều dải áp và kiểu ren lắp.',
    ],
    cautions: [
      'Vật liệu màng phải tương thích chất lỏng/khí.',
      'Cần van cách ly khi bảo trì.',
    ],
    adjust: (env) =>
      combine(
        corrosionPenalty(env, 25),
        vibrationPenalty(env, 8),
      ),
    source: unverified('Nguyên tắc bộ chuyển đổi áp suất 4–20 mA (tài liệu kỹ thuật chung)'),
  },
  {
    id: 'pressure-differential',
    measurement: 'pressure',
    label: 'Cảm biến áp suất chênh áp',
    principle: 'Đo chênh lệch áp giữa hai điểm, ví dụ trước và sau lọc.',
    signalType: 'AI (4–20 mA)',
    baseScore: 80,
    strengths: [
      'Phù hợp đo tắc lọc hoặc lưu lượng gián tiếp.',
      'Đo được chênh áp nhỏ.',
      'Có thể dùng cho khí và nước.',
    ],
    cautions: [
      'Ống dẫn có thể tắc hoặc rò.',
      'Cần lắp đặt đúng chiều cao và điểm lấy áp.',
    ],
    adjust: (env) => combine(dustPenalty(env, 8), humidityPenalty(env, 5)),
    source: unverified('Nguyên tắc đo chênh áp (tài liệu kỹ thuật chung)'),
  },
  {
    id: 'pressure-switch',
    measurement: 'pressure',
    label: 'Công tắc áp suất',
    principle: 'Tiếp điểm đóng/ngắt khi áp suất vượt một ngưỡng đặt trước.',
    signalType: 'DI (bật/tắt)',
    baseScore: 72,
    strengths: ['Đơn giản, dễ kiểm tra.', 'Tín hiệu DI dễ nối.', 'Phù hợp bảo vệ quá áp.'],
    cautions: ['Chỉ báo một ngưỡng, không đo liên tục.', 'Cần hiệu chuẩn ngưỡng.'],
    adjust: (env) => combine(corrosionPenalty(env, 15), vibrationPenalty(env, 8)),
    source: unverified('Nguyên tắc công tắc áp suất (tài liệu kỹ thuật chung)'),
  },
  {
    id: 'pressure-gauge-switch',
    measurement: 'pressure',
    label: 'Đồng hồ áp suất có tiếp điểm',
    principle: 'Đồng hồ cơ có kim và tiếp điểm báo ngưỡng.',
    signalType: 'DI (bật/tắt)',
    baseScore: 60,
    strengths: ['Nhìn trực tiếp được giá trị.', 'Không cần nguồn điện cho phần chỉ thị.'],
    cautions: [
      'Độ chính xác thấp, không ghi nhận liên tục.',
      'Tiếp điểm cơ dễ mòn.',
    ],
    adjust: (env) =>
      combine(corrosionPenalty(env, 20), vibrationPenalty(env, 12), dustPenalty(env, 5)),
    source: unverified('Nguyên tắc đồng hồ áp suất có tiếp điểm (tài liệu kỹ thuật chung)'),
  },

  // ===== PHÁT HIỆN VẬT =====
  {
    id: 'presence-inductive',
    measurement: 'presence',
    label: 'Cảm biến tiệm cận điện cảm',
    principle: 'Tạo từ trường và phát hiện vật kim loại tới gần.',
    signalType: 'DI (bật/tắt)',
    baseScore: 86,
    strengths: [
      'Không tiếp xúc, độ bền cao.',
      'Phát hiện kim loại nhanh và ổn định.',
      'Tín hiệu DI dễ nối PLC.',
    ],
    cautions: [
      'Chỉ phát hiện kim loại.',
      'Khoảng cách phát hiện ngắn, phụ thuộc vật liệu.',
    ],
    adjust: (env) =>
      combine(corrosionPenalty(env, 8), dustPenalty(env, 5), vibrationPenalty(env, 3)),
    source: unverified('Nguyên tắc cảm biến tiệm cận điện cảm (tài liệu kỹ thuật chung)'),
  },
  {
    id: 'presence-photoelectric',
    measurement: 'presence',
    label: 'Cảm biến quang điện',
    principle: 'Dùng chùm sáng phát và thu để phát hiện vật cắt chùm.',
    signalType: 'DI (bật/tắt)',
    baseScore: 88,
    strengths: [
      'Phát hiện được nhiều loại vật, kể cả phi kim.',
      'Khoảng cách phát hiện xa hơn tiệm cận.',
      'Phản ứng nhanh.',
    ],
    cautions: [
      'Bụi bẩn che mắt thu/phát.',
      'Ánh sáng mạnh hoặc bề mặt bóng có thể gây nhiễu.',
    ],
    adjust: (env) =>
      combine(
        dustPenalty(env, 20),
        humidityPenalty(env, 10),
        waterPenalty(env, 10),
      ),
    source: unverified('Nguyên tắc cảm biến quang điện (tài liệu kỹ thuật chung)'),
  },
  {
    id: 'presence-ultrasonic',
    measurement: 'presence',
    label: 'Cảm biến tiệm cận siêu âm',
    principle: 'Phát sóng âm và đo vật phản xạ để phát hiện vật.',
    signalType: 'DI hoặc AI',
    baseScore: 78,
    strengths: [
      'Phát hiện được vật trong suốt, phi kim.',
      'Không bị ảnh hưởng bởi màu bề mặt.',
    ],
    cautions: [
      'Bụi, gió và bề mặt mềm có thể làm sai.',
      'Vùng phát hiện phụ thuộc hình dạng vật.',
    ],
    adjust: (env) =>
      combine(dustPenalty(env, 12), vibrationPenalty(env, 5), humidityPenalty(env, 5)),
    source: unverified('Nguyên tắc cảm biến tiệm cận siêu âm (tài liệu kỹ thuật chung)'),
  },
  {
    id: 'presence-limit-switch',
    measurement: 'presence',
    label: 'Công tắc hành trình cơ khí',
    principle: 'Vật chạm vào cần gạt làm đóng/ngắt tiếp điểm.',
    signalType: 'DI (bật/tắt)',
    baseScore: 72,
    strengths: ['Rất dễ hiểu và kiểm tra.', 'Không cần hiệu chuẩn phức tạp.'],
    cautions: [
      'Phải tiếp xúc vật, dễ mài mòn.',
      'Rung và bụi có thể làm tiếp điểm kém.',
    ],
    adjust: (env) =>
      combine(vibrationPenalty(env, 12), dustPenalty(env, 8), corrosionPenalty(env, 8)),
    source: unverified('Nguyên tắc công tắc hành trình (tài liệu kỹ thuật chung)'),
  },

  // ===== KHÍ =====
  {
    id: 'gas-catalytic',
    measurement: 'gas',
    label: 'Cảm biến xúc tác đốt cháy (đo khí cháy)',
    principle: 'Khí cháy cháy trên mặt xúc tác làm thay đổi nhiệt độ/điện trở.',
    signalType: 'AI hoặc DI',
    baseScore: 82,
    strengths: [
      'Phổ biến để phát hiện khí dễ cháy.',
      'Có thể báo theo % giới hạn nổ thấp (LEL).',
    ],
    cautions: [
      'Cần oxy để hoạt động.',
      'Có thể bị ngộ độc bởi một số hóa chất.',
      'Phải hiệu chuẩn định kỳ.',
    ],
    adjust: (env) =>
      combine(corrosionPenalty(env, 25), humidityPenalty(env, 10)),
    source: SOURCE_GAS,
  },
  {
    id: 'gas-electrochemical',
    measurement: 'gas',
    label: 'Cảm biến điện hóa (đo khí độc)',
    principle: 'Khí phản ứng tại điện cực sinh dòng điện nhỏ tỉ lệ nồng độ.',
    signalType: 'AI (4–20 mA hoặc tín hiệu số)',
    baseScore: 86,
    strengths: [
      'Phù hợp đo nồng độ khí độc ở mức thấp.',
      'Tiêu thụ ít điện năng.',
      'Có thể chọn loại theo từng loại khí.',
    ],
    cautions: [
      'Tuổi thọ cảm biến có hạn, phải thay định kỳ.',
      'Cần hiệu chuẩn bằng khí chuẩn.',
      'Không dùng thay thế thiết bị phòng nổ.',
    ],
    adjust: (env) =>
      combine(humidityPenalty(env, 10), corrosionPenalty(env, 10), dustPenalty(env, 5)),
    source: SOURCE_GAS,
  },
  {
    id: 'gas-ndir',
    measurement: 'gas',
    label: 'Cảm biến hồng ngoại không tán sắc (NDIR)',
    principle: 'Đo lượng hồng ngoại bị khí hấp thụ ở bước sóng đặc trưng.',
    signalType: 'AI (4–20 mA hoặc tín hiệu số)',
    baseScore: 84,
    strengths: [
      'Ít bị ngộ độc hơn cảm biến xúc tác.',
      'Phù hợp đo khí như CO2, CH4 trong một số dải.',
      'Độ ổn định tốt.',
    ],
    cautions: [
      'Chỉ đo được khí có hấp thụ hồng ngoại phù hợp.',
      'Bụi và hơi nước ảnh hưởng đường đo.',
      'Cần hiệu chuẩn định kỳ.',
    ],
    adjust: (env) => combine(dustPenalty(env, 10), humidityPenalty(env, 8)),
    source: SOURCE_GAS,
  },
  {
    id: 'gas-mos',
    measurement: 'gas',
    label: 'Cảm biến bán dẫn oxit kim loại (MOS)',
    principle: 'Khí làm thay đổi độ dẫn điện của lớp oxit kim loại nung nóng.',
    signalType: 'AI hoặc DI',
    baseScore: 68,
    strengths: ['Nhạy với nhiều loại khí.', 'Kích thước nhỏ, giá thành thấp.'],
    cautions: [
      'Dễ bị ảnh hưởng bởi độ ẩm và nhiệt độ.',
      'Độ chọn lọc kém, dễ báo nhầm.',
      'Cần làm nóng và hiệu chuẩn.',
    ],
    adjust: (env) =>
      combine(humidityPenalty(env, 18), dustPenalty(env, 8), corrosionPenalty(env, 10)),
    source: SOURCE_GAS,
  },
];

export interface SelectorRecommendation {
  option: SelectorOption;
  score: number;
  envNotes: string[];
}

export interface SelectorResult {
  blocked: boolean;
  warning: string | null;
  ip: { code: string; reasons: string[]; source: SourceRef };
  material: { label: string; reasons: string[]; source: SourceRef };
  selected: SelectorRecommendation[];
  rejected: Array<{ option: SelectorOption; reason: string; score: number }>;
  generalNotes: string[];
  sources: SourceRef[];
}

export function ipRequirement(env: Environment): {
  code: string;
  reasons: string[];
  source: SourceRef;
} {
  let dustDigit = env.dust === 'high' ? 6 : 5;
  let waterDigit = 4;
  const reasons: string[] = [];

  if (env.dust === 'high') {
    reasons.push(
      'Bụi cao: chọn chữ số thứ nhất là 6 (kín bụi) thay vì 5 (chống bụi một phần).',
    );
  } else {
    reasons.push(
      `Bụi ${env.dust === 'medium' ? 'trung bình' : 'thấp'}: chữ số thứ nhất tối thiểu là 5.`,
    );
  }

  if (env.water === 'submersion') {
    waterDigit = 7;
    reasons.push(
      'Có nguy cơ ngâm nước: chữ số thứ hai tối thiểu là 7. Độ sâu và thời gian ngâm chưa được xác định, cần kỹ sư kiểm tra (có thể cần IP68).',
    );
  } else if (env.water === 'spray') {
    waterDigit = 5;
    reasons.push('Có xịt nước: chữ số thứ hai tối thiểu là 5.');
  } else if (env.water === 'splash') {
    waterDigit = 4;
    reasons.push('Có bắn nước: chữ số thứ hai tối thiểu là 4.');
  } else {
    reasons.push('Không có nước trực tiếp: vẫn chọn tối thiểu chữ số 4 để phòng ẩm và bắn nhẹ.');
  }

  if (env.location === 'outdoor') {
    dustDigit = Math.max(dustDigit, 6);
    waterDigit = Math.max(waterDigit, 5);
    reasons.push('Lắp ngoài trời: nâng tối thiểu lên IP65 để phòng mưa và bụi.');
  }

  return {
    code: `IP${dustDigit}${waterDigit}`,
    reasons,
    source: SOURCE_IP,
  };
}

export function materialRecommendation(env: Environment): {
  label: string;
  reasons: string[];
  source: SourceRef;
} {
  if (env.corrosive) {
    const label =
      env.water === 'submersion'
        ? 'Thép không gỉ 316L, vỏ kín IP68; kiểm tra bảng tương thích hóa chất'
        : 'Thép không gỉ 316L hoặc vật liệu được chứng nhận tương thích hóa chất';
    return {
      label,
      reasons: [
        'Có hóa chất ăn mòn: không chọn vỏ nhựa thông thường hoặc thép 304 nếu chưa kiểm tra tương thích.',
        'Cần kiểm tra cả vật liệu phần tiếp xúc chất lỏng/khí, không chỉ vỏ ngoài.',
      ],
      source: SOURCE_MATERIAL,
    };
  }
  if (env.location === 'outdoor') {
    return {
      label: 'Nhựa PC ổn định UV hoặc thép không gỉ 304, vỏ tối thiểu IP65',
      reasons: [
        'Ngoài trời: cần chống tia UV và chênh lệch nhiệt độ.',
        'Tránh nhựa ABS thường nếu không có lớp bảo vệ UV.',
      ],
      source: SOURCE_MATERIAL,
    };
  }
  if (env.vibration) {
    return {
      label: 'Vỏ đúc nhôm gắn đệm chống rung, hoặc vỏ nhựa PC có giá đỡ chắc chắn',
      reasons: [
        'Có rung: cần vỏ cứng và gắn chắc để tránh lỏng đầu nối.',
        'Nên cố định dây và dùng đầu nối có khóa.',
      ],
      source: SOURCE_MATERIAL,
    };
  }
  if (env.water === 'submersion' || env.water === 'spray') {
    return {
      label: 'Thép không gỉ 304/316L hoặc nhựa kỹ thuật chịu nước, vỏ kín theo mã IP',
      reasons: [
        'Có nước: cần vỏ kín và vật liệu không bị nứt do ẩm.',
        'Kiểm tra gioăng và đường cáp, không chỉ thân vỏ.',
      ],
      source: SOURCE_MATERIAL,
    };
  }
  return {
    label: 'Nhựa ABS/PC hoặc vỏ kim loại sơn bảo vệ, đạt mã IP tối thiểu',
    reasons: [
      'Môi trường trong nhà, ít hóa chất: vật liệu thông dụng là đủ về mặt tham khảo.',
      'Vẫn cần kiểm tra nhiệt độ và va đập thực tế.',
    ],
    source: SOURCE_MATERIAL,
  };
}

export function evaluateSelector(
  env: Environment,
  measurement: Measurement,
): SelectorResult {
  const ip = ipRequirement(env);
  const material = materialRecommendation(env);
  const generalNotes = [
    'Không ghi giá hoặc mã sản phẩm cụ thể: cần đối chiếu datasheet, chứng nhận và thử thực tế.',
    'Mã IP là mức tối thiểu tham khảo; lắp đặt, gioăng và đường cáp cũng quyết định độ kín.',
    'Nhiệt độ môi trường cần nằm trong dải làm việc của thiết bị; web không tự chọn model.',
  ];

  if (env.explosionRisk) {
    return {
      blocked: true,
      warning:
        'Môi trường có nguy cơ cháy nổ. Web KHÔNG đề xuất thiết bị trong trường hợp này. Cần kỹ sư chuyên môn về phòng nổ đánh giá khu vực, chọn thiết bị có chứng nhận phù hợp và thiết kế lắp đặt theo tiêu chuẩn. Không dùng bản nháp này để chọn thiết bị thật.',
      ip,
      material,
      selected: [],
      rejected: [],
      generalNotes,
      sources: [ip.source, material.source],
    };
  }

  const scored = SELECTOR_OPTIONS.filter((option) => option.measurement === measurement)
    .map((option) => {
      const adjustment = option.adjust(env);
      return {
        option,
        score: option.baseScore + adjustment.delta,
        envNotes: adjustment.notes,
      };
    })
    .sort((a, b) => b.score - a.score || a.option.id.localeCompare(b.option.id));

  const selected = scored.slice(0, 3);
  const rejected = scored.slice(3).map((entry) => {
    const reason =
      entry.envNotes.length > 0
        ? entry.envNotes[0]
        : 'Điểm phù hợp thấp hơn các phương án được chọn trong cùng đại lượng và môi trường này.';
    return { option: entry.option, reason, score: entry.score };
  });

  const sources: SourceRef[] = [ip.source, material.source];
  for (const entry of scored) {
    if (!sources.some((s) => s.label === entry.option.source.label)) {
      sources.push(entry.option.source);
    }
  }

  return {
    blocked: false,
    warning:
      measurement === 'gas'
        ? 'Đo khí có thể liên quan an toàn tính mạng. Cần kỹ sư chuyên môn chọn loại khí, dải đo, vị trí lắp, hiệu chuẩn và chứng nhận. Web chỉ nêu nguyên lý, không thay thế thiết kế an toàn.'
        : null,
    ip,
    material,
    selected,
    rejected,
    generalNotes,
    sources,
  };
}
